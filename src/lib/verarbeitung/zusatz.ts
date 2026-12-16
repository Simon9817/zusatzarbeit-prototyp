import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KiVorgang } from "@/lib/ki/schema";
import { zahlBelegt, zitatBelegt } from "@/lib/domain/zahlen";
import { inhaltsHash } from "@/lib/domain/hash";
import { pruefeZusatzarbeitUebergang, UnerlaubterUebergang, type ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { euro } from "@/lib/domain/geld";
import { ereignis, type BerichtZeile } from "./bericht";
import { FREIGABE_TAGE, linkAnlegen, linksWiderrufen, type LinkZeile } from "./kundenlink";
import { anMonteurSenden, mitarbeiterLaden } from "./senden";

export type KiZusatz = NonNullable<KiVorgang["zusatzarbeit"]>;

export type ZusatzZeile = {
  id: string;
  betrieb_id: string;
  baustelle_id: string;
  bericht_id: string | null;
  mitarbeiter_id: string | null;
  titel: string;
  grund: string | null;
  abrechnungsart: "nach_aufwand" | "pauschal";
  geschaetzte_stunden: number | null;
  geschaetztes_material: string | null;
  status: ZusatzarbeitStatus;
  ohne_vorherige_freigabe: boolean;
  quelle_nachricht_id: string | null;
  quelle_zitat: string | null;
  stundensatz_cent: number | null;
  freigabe_angefragt_am: string | null;
  foto_nachrichten: string[];
  erstellt_am: string;
};

export async function ladeZusatz(db: SupabaseClient, betriebId: string, id: string): Promise<ZusatzZeile> {
  const { data, error } = await db.from("zusatzarbeiten").select("*").eq("betrieb_id", betriebId).eq("id", id).single();
  if (error || !data) throw new Error("Zusatzarbeit nicht gefunden");
  return { ...data, geschaetzte_stunden: data.geschaetzte_stunden === null ? null : Number(data.geschaetzte_stunden) } as ZusatzZeile;
}

/**
 * Statuswechsel nach der festen Zustandsmaschine.
 * "erledigt" ohne Freigabe ist nur mit dauerhafter Markierung erlaubt.
 */
export async function zusatzStatus(
  db: SupabaseClient,
  z: ZusatzZeile,
  neu: ZusatzarbeitStatus,
  akteur: string,
  extra: Partial<Pick<ZusatzZeile, "ohne_vorherige_freigabe" | "bericht_id" | "freigabe_angefragt_am">> = {},
) {
  if (z.status !== neu) pruefeZusatzarbeitUebergang(z.status, neu);
  const ohne = extra.ohne_vorherige_freigabe ?? z.ohne_vorherige_freigabe;
  if (neu === "erledigt" && z.status !== "freigegeben" && !ohne && !["unterschrieben", "abrechnungsbereit"].includes(z.status)) {
    throw new UnerlaubterUebergang("Zusatzarbeit (ohne Markierung)", z.status, neu);
  }
  const { error } = await db
    .from("zusatzarbeiten")
    .update({ status: neu, ...extra, aktualisiert_am: new Date().toISOString() })
    .eq("betrieb_id", z.betrieb_id)
    .eq("id", z.id);
  if (error) throw new Error("Status der Zusatzarbeit konnte nicht gesetzt werden");
  await ereignis(db, z.betrieb_id, "status", "zusatzarbeit", z.id, akteur, { von: z.status, nach: neu, ...extra });
  return { ...z, status: neu, ...extra } as ZusatzZeile;
}

async function stundensatz(db: SupabaseClient, betriebId: string, mitarbeiterId: string | null) {
  const [{ data: b }, { data: m }] = await Promise.all([
    db.from("betriebe").select("stundensatz_cent").eq("id", betriebId).single(),
    mitarbeiterId
      ? db.from("mitarbeiter").select("stundensatz_cent").eq("betrieb_id", betriebId).eq("id", mitarbeiterId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return (m?.stundensatz_cent as number | null | undefined) ?? (b?.stundensatz_cent as number | null) ?? null;
}

/** Legt den Entwurf einer Zusatzarbeit an. Nur belegte Zahlen werden übernommen. */
export async function zusatzEntwurfAnlegen(
  db: SupabaseClient,
  a: {
    betriebId: string;
    baustelleId: string;
    mitarbeiterId: string;
    zusatz: KiZusatz;
    nachricht: { id: string; text: string };
    fotos: string[];
  },
): Promise<ZusatzZeile> {
  const z = a.zusatz;
  const stunden = z.geschaetzte_stunden_genannt !== null && zahlBelegt(z.geschaetzte_stunden_genannt, a.nachricht.text) ? z.geschaetzte_stunden_genannt : null;
  const { data, error } = await db
    .from("zusatzarbeiten")
    .insert({
      betrieb_id: a.betriebId,
      baustelle_id: a.baustelleId,
      mitarbeiter_id: a.mitarbeiterId,
      titel: z.titel.slice(0, 200),
      grund: z.grund,
      geschaetzte_stunden: stunden,
      geschaetztes_material: z.material_hinweis,
      quelle_nachricht_id: a.nachricht.id,
      quelle_zitat: zitatBelegt(z.zitat, a.nachricht.text) ? z.zitat : null,
      stundensatz_cent: await stundensatz(db, a.betriebId, a.mitarbeiterId),
      foto_nachrichten: a.fotos,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error("Zusatzarbeit konnte nicht angelegt werden");
  await ereignis(db, a.betriebId, "angelegt", "zusatzarbeit", data.id, "bot", {});
  return ladeZusatz(db, a.betriebId, data.id);
}

/** Übernimmt eine Präzisierung des Monteurs in den Entwurf (ersetzt, legt nichts doppelt an). */
export async function zusatzEntwurfAendern(
  db: SupabaseClient,
  z: ZusatzZeile,
  neu: KiZusatz,
  nachricht: { id: string; text: string },
) {
  const stunden =
    neu.geschaetzte_stunden_genannt !== null && zahlBelegt(neu.geschaetzte_stunden_genannt, nachricht.text)
      ? neu.geschaetzte_stunden_genannt
      : z.geschaetzte_stunden;
  await db
    .from("zusatzarbeiten")
    .update({
      titel: neu.titel ? neu.titel.slice(0, 200) : z.titel,
      grund: neu.grund ?? z.grund,
      geschaetzte_stunden: stunden,
      geschaetztes_material: neu.material_hinweis ?? z.geschaetztes_material,
      aktualisiert_am: new Date().toISOString(),
    })
    .eq("betrieb_id", z.betrieb_id)
    .eq("id", z.id)
    .eq("status", "entwurf");
  return ladeZusatz(db, z.betrieb_id, z.id);
}

export function geschaetzteKostenCent(z: Pick<ZusatzZeile, "geschaetzte_stunden" | "stundensatz_cent">) {
  if (z.geschaetzte_stunden === null || z.stundensatz_cent === null) return null;
  return Math.round(z.geschaetzte_stunden * z.stundensatz_cent);
}

/** Entwurf, wie ihn der Monteur vor dem Absenden sieht. */
export function zusatzEntwurfText(z: ZusatzZeile, baustelle: string): string {
  const zeilen = [`Zusatzarbeit für ${baustelle}:`, `Arbeit: ${z.titel}`];
  if (z.grund) zeilen.push(`Grund: ${z.grund}`);
  zeilen.push(`Abrechnung: nach Aufwand${z.stundensatz_cent !== null ? `, ${euro(z.stundensatz_cent)} pro Stunde` : ""}`);
  if (z.geschaetzte_stunden !== null) zeilen.push(`Geschätzt: ca. ${z.geschaetzte_stunden.toLocaleString("de-DE")} Std.`);
  if (z.geschaetztes_material) zeilen.push(`Material: ${z.geschaetztes_material}`);
  if (z.foto_nachrichten.length) zeilen.push(`Fotos: ${z.foto_nachrichten.length}`);
  return zeilen.join("\n");
}

/** Schickt die Zusatzarbeit zur Freigabe: neuer Link, alte Links werden ungültig. */
export async function zurFreigabe(db: SupabaseClient, z: ZusatzZeile, akteur: string) {
  if (!["entwurf", "beim_kunden", "keine_antwort"].includes(z.status)) {
    throw new UnerlaubterUebergang("Zusatzarbeit", z.status, "beim_kunden");
  }
  await linksWiderrufen(db, z.betrieb_id, { zusatzarbeitId: z.id });
  await zusatzStatus(db, z, "beim_kunden", akteur, { freigabe_angefragt_am: new Date().toISOString() });
  const link = await linkAnlegen(db, z.betrieb_id, { zweck: "freigabe", zusatzarbeitId: z.id }, FREIGABE_TAGE);
  await ereignis(db, z.betrieb_id, "link", "zusatzarbeit", z.id, akteur, { zweck: "freigabe", link_id: link.id });
  return link;
}

export type FreigabeAnsicht = {
  betrieb: string;
  kunde: string;
  baustelle: string;
  adresse: string | null;
  monteur: string | null;
  titel: string;
  grund: string | null;
  abrechnungsart: string;
  stundensatz_cent: number | null;
  geschaetzte_stunden: number | null;
  geschaetzte_kosten_cent: number | null;
  material: string | null;
  bereits_ausgefuehrt: boolean;
};

/** Genau das, was der Kunde sieht. Der Hash davon wird mit der Entscheidung gespeichert. */
export async function freigabeAnsicht(db: SupabaseClient, z: ZusatzZeile): Promise<FreigabeAnsicht> {
  const { data } = await db
    .from("baustellen")
    .select("bezeichnung, adresse, kunden(name), betriebe(name)")
    .eq("betrieb_id", z.betrieb_id)
    .eq("id", z.baustelle_id)
    .single();
  const bs = data as unknown as { bezeichnung: string; adresse: string | null; kunden: { name: string }; betriebe: { name: string } };
  const ma = await mitarbeiterLaden(db, z.betrieb_id, z.mitarbeiter_id);
  return {
    betrieb: bs.betriebe.name,
    kunde: bs.kunden.name,
    baustelle: bs.bezeichnung,
    adresse: bs.adresse,
    monteur: ma?.name ?? null,
    titel: z.titel,
    grund: z.grund,
    abrechnungsart: z.abrechnungsart === "pauschal" ? "Pauschal" : "Nach Aufwand (Stunden und Material)",
    stundensatz_cent: z.stundensatz_cent,
    geschaetzte_stunden: z.geschaetzte_stunden,
    geschaetzte_kosten_cent: geschaetzteKostenCent(z),
    material: z.geschaetztes_material,
    bereits_ausgefuehrt: ["erledigt", "unterschrieben", "abrechnungsbereit", "uebergeben"].includes(z.status),
  };
}

export type Entscheidung = { entscheidung: "freigegeben" | "abgelehnt"; name: string; kommentar: string | null };

export type EntscheidungsErgebnis =
  | { ok: true; zeitpunkt: "vorher" | "nachtraeglich" }
  | { ok: false; grund: "schon_entschieden" | "nicht_moeglich" };

/**
 * Speichert die Entscheidung des Kunden (unveränderlich, mit Hash des gezeigten Inhalts)
 * und informiert den Monteur sofort.
 */
export async function freigabeEntscheiden(db: SupabaseClient, link: LinkZeile, e: Entscheidung): Promise<EntscheidungsErgebnis> {
  if (link.zweck !== "freigabe" || !link.zusatzarbeit_id) return { ok: false, grund: "nicht_moeglich" };
  const z = await ladeZusatz(db, link.betrieb_id, link.zusatzarbeit_id);
  const vorher = ["beim_kunden", "keine_antwort"].includes(z.status);
  const nachtraeglich = z.ohne_vorherige_freigabe && ["erledigt", "unterschrieben", "abrechnungsbereit"].includes(z.status);
  if (!vorher && !nachtraeglich) return { ok: false, grund: "schon_entschieden" };
  const ansicht = await freigabeAnsicht(db, z);
  const zeitpunkt = vorher ? "vorher" : "nachtraeglich";
  const { error } = await db.from("freigaben").insert({
    betrieb_id: z.betrieb_id,
    zusatzarbeit_id: z.id,
    entscheidung: e.entscheidung,
    name: e.name,
    kommentar: e.kommentar,
    zeitpunkt_art: zeitpunkt,
    inhalt_hash: inhaltsHash(ansicht),
  });
  if (error) {
    if (error.code === "23505") return { ok: false, grund: "schon_entschieden" };
    throw new Error("Entscheidung konnte nicht gespeichert werden");
  }
  if (vorher) await zusatzStatus(db, z, e.entscheidung, "kunde");
  await ereignis(db, z.betrieb_id, "entscheidung", "zusatzarbeit", z.id, "kunde", { entscheidung: e.entscheidung, zeitpunkt });
  await db
    .from("kundenlinks")
    .update({ widerrufen_am: new Date().toISOString() })
    .eq("betrieb_id", z.betrieb_id)
    .eq("zusatzarbeit_id", z.id)
    .neq("id", link.id)
    .is("widerrufen_am", null);

  const ma = await mitarbeiterLaden(db, z.betrieb_id, z.mitarbeiter_id);
  if (ma) {
    const text =
      e.entscheidung === "freigegeben"
        ? vorher
          ? `Freigabe da: ${e.name} hat „${z.titel}“ freigegeben. Du kannst anfangen. Schick mir danach kurz, was du gemacht hast.`
          : `${e.name} hat „${z.titel}“ nachträglich freigegeben.`
        : `${e.name} hat „${z.titel}“ abgelehnt${e.kommentar ? ` („${e.kommentar}“)` : ""}. Bitte nicht ausführen. Bei Fragen ruf im Büro an.`;
    await anMonteurSenden(db, { betriebId: z.betrieb_id, mitarbeiter: ma, texte: [text], antwortAuf: null, bezug: { zusatzarbeit: z.id } });
  }
  return { ok: true, zeitpunkt };
}

/** Büro markiert: Kunde hat nicht reagiert. Monteur wird informiert. */
export async function keineAntwort(db: SupabaseClient, z: ZusatzZeile, akteur: string) {
  await zusatzStatus(db, z, "keine_antwort", akteur);
  const ma = await mitarbeiterLaden(db, z.betrieb_id, z.mitarbeiter_id);
  if (ma) {
    await anMonteurSenden(db, {
      betriebId: z.betrieb_id,
      mitarbeiter: ma,
      texte: [`Zu „${z.titel}“ hat der Kunde noch nicht entschieden. Bitte erst anfangen, wenn das Büro Bescheid gibt.`],
      antwortAuf: null,
      bezug: { zusatzarbeit: z.id },
    });
  }
}

const OFFEN_FUER_BERICHT: ZusatzarbeitStatus[] = ["entwurf", "beim_kunden", "keine_antwort", "freigegeben", "abgelehnt"];

/** Sucht die passende, noch nicht ausgeführte Zusatzarbeit zu einem neuen Regiebericht. */
export async function zusatzFuerBericht(db: SupabaseClient, bericht: BerichtZeile): Promise<ZusatzZeile | null> {
  const { data: verknuepft } = await db
    .from("zusatzarbeiten")
    .select("id")
    .eq("betrieb_id", bericht.betrieb_id)
    .eq("bericht_id", bericht.id)
    .limit(1)
    .maybeSingle();
  if (verknuepft) return ladeZusatz(db, bericht.betrieb_id, verknuepft.id);
  if (bericht.art !== "regie") return null;
  const seit = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await db
    .from("zusatzarbeiten")
    .select("id")
    .eq("betrieb_id", bericht.betrieb_id)
    .eq("baustelle_id", bericht.baustelle_id)
    // Auch ein Kollege kann die freigegebene Arbeit ausführen: Zuordnung über die Baustelle.
    .is("bericht_id", null)
    .in("status", OFFEN_FUER_BERICHT)
    .gte("erstellt_am", seit)
    .order("erstellt_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  await db.from("zusatzarbeiten").update({ bericht_id: bericht.id }).eq("betrieb_id", bericht.betrieb_id).eq("id", data.id);
  return ladeZusatz(db, bericht.betrieb_id, data.id);
}

/** Zeile für die Zusammenfassung an den Monteur. */
export function freigabeHinweis(z: ZusatzZeile | null): string {
  if (!z) return "Achtung: Für diese Arbeit gibt es keine Freigabe des Kunden. Sie wird als „ohne vorherige Freigabe“ markiert.";
  switch (z.status) {
    case "freigegeben":
      return `Freigabe: vom Kunden vor Beginn freigegeben („${z.titel}“).`;
    case "abgelehnt":
      return `Achtung: Der Kunde hat „${z.titel}“ abgelehnt. Die Arbeit wird als „ohne vorherige Freigabe“ markiert.`;
    case "beim_kunden":
    case "keine_antwort":
    case "entwurf":
      return `Achtung: Der Kunde hat „${z.titel}“ noch nicht freigegeben. Die Arbeit wird als „ohne vorherige Freigabe“ markiert.`;
    default:
      return z.ohne_vorherige_freigabe ? "Achtung: ohne vorherige Freigabe des Kunden." : "Freigabe: vom Kunden vor Beginn freigegeben.";
  }
}

/**
 * Bei Bestätigung eines Regieberichts: Zusatzarbeit auf "erledigt".
 * Ohne Freigabe vor Beginn wird sie dauerhaft markiert; fehlt sie ganz, wird sie angelegt.
 */
export async function zusatzBeiBestaetigung(db: SupabaseClient, bericht: BerichtZeile, akteur: string): Promise<ZusatzZeile | null> {
  if (bericht.art !== "regie") return null;
  let z = await zusatzFuerBericht(db, bericht);
  if (!z) {
    const { data, error } = await db
      .from("zusatzarbeiten")
      .insert({
        betrieb_id: bericht.betrieb_id,
        baustelle_id: bericht.baustelle_id,
        bericht_id: bericht.id,
        mitarbeiter_id: bericht.mitarbeiter_id,
        titel: (bericht.taetigkeit ?? "Arbeit laut Regiebericht").slice(0, 200),
        quelle_nachricht_id: bericht.taetigkeit_quelle_id,
        quelle_zitat: bericht.taetigkeit_zitat,
        ohne_vorherige_freigabe: true,
        stundensatz_cent: await stundensatz(db, bericht.betrieb_id, bericht.mitarbeiter_id),
      })
      .select("id")
      .single();
    if (error || !data) throw new Error("Zusatzarbeit konnte nicht angelegt werden");
    await ereignis(db, bericht.betrieb_id, "angelegt", "zusatzarbeit", data.id, akteur, { ohne_vorherige_freigabe: true });
    z = await ladeZusatz(db, bericht.betrieb_id, data.id);
  }
  if (z.status === "erledigt" || z.status === "unterschrieben" || z.status === "abrechnungsbereit") return z;
  const ohne = z.status !== "freigegeben";
  return zusatzStatus(db, z, "erledigt", akteur, ohne ? { ohne_vorherige_freigabe: true } : {});
}
