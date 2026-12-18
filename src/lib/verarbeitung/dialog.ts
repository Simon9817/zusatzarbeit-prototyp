import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { aiProvider, speechProvider } from "@/lib/providers";
import { KiUngueltig } from "@/lib/providers/ai/types";
import { VorgangSchema, type KiEingabe, type KiVorgang } from "@/lib/ki/schema";
import { heuteIso } from "@/lib/domain/zeit";
import { normalisiere } from "@/lib/domain/zahlen";
import {
  entwurfAnlegen,
  fehlendeAngaben,
  korrekturAnwenden,
  ladeBericht,
  ladePositionen,
  offenenEntwurfFinden,
  versionAnlegen,
  vorgangUebernehmen,
  zusammenfassungText,
  nachrichtVerknuepfen,
  type BerichtZeile,
  type Fehlend,
  type Pflichtfelder,
} from "./bericht";
import { T } from "./texte";
import { istZustimmung } from "./zustimmung";
import { anMonteurSenden } from "./senden";
import {
  freigabeHinweis,
  ladeZusatz,
  zurFreigabe,
  zusatzBeiBestaetigung,
  zusatzEntwurfAendern,
  zusatzEntwurfAnlegen,
  zusatzEntwurfText,
  zusatzFuerBericht,
} from "./zusatz";
import { nachAenderung, unterschriftLinkAnlegen } from "./unterschrift";

/** Worauf der Bot beim Monteur wartet. */
const ZustandSchema = z.object({
  erwartet: z
    .discriminatedUnion("art", [
      z.object({ art: z.literal("bestaetigung"), berichtId: z.string() }),
      z.object({ art: z.literal("angabe"), feld: z.enum(["taetigkeit", "stunden", "material"]), berichtId: z.string() }),
      z.object({ art: z.literal("zusatz"), zusatzId: z.string() }),
      /** „Letzten Eintrag ändern“: der Bot hat den letzten Bericht gezeigt und wartet auf die Änderung. */
      z.object({ art: z.literal("aenderung"), berichtId: z.string() }),
      z.object({
        art: z.literal("baustelle"),
        optionen: z.array(z.string()),
        vorgang: VorgangSchema,
        nachrichtId: z.string(),
      }),
    ])
    .nullable()
    .default(null),
  warteschlange: z.array(z.object({ vorgang: VorgangSchema, nachrichtId: z.string() })).default([]),
  kiHinweisAm: z.string().nullable().default(null),
  /** Fotos ohne Zuordnung; sie hängen am nächsten Bericht oder an der nächsten Zusatzarbeit. */
  offeneFotos: z.array(z.object({ id: z.string(), datum: z.string() })).default([]),
});
type Zustand = z.infer<typeof ZustandSchema>;

type Kontext = {
  db: SupabaseClient;
  betrieb: { id: string; name: string; pflichtfelder: Pflichtfelder };
  mitarbeiter: { id: string; name: string; telefon: string };
  kollegen: { id: string; name: string }[];
  nachricht: { id: string; text: string; kanal: "simulator" | "whatsapp"; typ: string };
  zustand: Zustand;
  antworten: string[];
  beispiel: boolean;
};


export async function nachrichtVerarbeiten(db: SupabaseClient, nachrichtId: string): Promise<void> {
  const { data: n, error } = await db
    .from("nachrichten")
    .select("id, betrieb_id, mitarbeiter_id, kanal, typ, text, transkript, gegenstelle, roh")
    .eq("id", nachrichtId)
    .single();
  if (error || !n) throw new Error("Nachricht nicht gefunden");
  const b = n.betrieb_id as string;

  const [{ data: betrieb }, { data: ma }, { data: kollegen }, { data: gespraech }] = await Promise.all([
    db.from("betriebe").select("id, name, pflichtfelder").eq("id", b).single(),
    db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", b).eq("id", n.mitarbeiter_id).single(),
    db.from("mitarbeiter").select("id, name").eq("betrieb_id", b).eq("aktiv", true),
    db.from("gespraeche").select("zustand").eq("betrieb_id", b).eq("mitarbeiter_id", n.mitarbeiter_id).maybeSingle(),
  ]);
  if (!betrieb || !ma) throw new Error("Betrieb oder Mitarbeiter fehlt");

  const k: Kontext = {
    db,
    betrieb: { id: betrieb.id, name: betrieb.name, pflichtfelder: betrieb.pflichtfelder as Pflichtfelder },
    mitarbeiter: ma,
    kollegen: kollegen ?? [],
    nachricht: { id: n.id, text: "", kanal: n.kanal, typ: n.typ },
    zustand: ZustandSchema.parse(gespraech?.zustand ?? {}),
    antworten: [],
    beispiel: false,
  };

  // 1. Text ermitteln (Sprache → Text). Unverständliches wird nicht geraten.
  let text: string | null = n.text;
  if (n.typ === "sprache") {
    text = n.transkript;
    if (!text) {
      const audio = await sprachdateiLaden(db, b, n.id, n.roh as Record<string, unknown> | null);
      const t = audio ? await speechProvider().transkribieren(audio) : ({ ok: false, grund: "fehler" } as const);
      if (!t.ok) {
        k.antworten.push(t.grund === "nicht_verfuegbar" ? T.spracheBeispielmodus : T.spracheUnverstaendlich);
        return abschliessen(k);
      }
      text = t.text;
      if (t.beispiel) k.beispiel = true;
      await db.from("nachrichten").update({ transkript: t.text, transkript_quelle: t.quelle }).eq("betrieb_id", b).eq("id", n.id);
    }
  }
  if (n.typ === "bild") {
    const heute = heuteIso();
    k.zustand.offeneFotos = k.zustand.offeneFotos.filter((f) => f.datum === heute);
    const e = k.zustand.erwartet;
    if (e?.art === "zusatz") {
      const z = await ladeZusatz(db, b, e.zusatzId);
      await db.from("zusatzarbeiten").update({ foto_nachrichten: [...z.foto_nachrichten, n.id] }).eq("betrieb_id", b).eq("id", z.id);
      if (!text) k.antworten.push(T.fotoZurZusatzarbeit);
    } else if (e && e.art !== "baustelle") {
      await nachrichtVerknuepfen(db, b, e.berichtId, n.id);
      if (!text) k.antworten.push(T.fotoZumBericht);
    } else {
      k.zustand.offeneFotos.push({ id: n.id, datum: heute });
      if (!text) k.antworten.push(T.fotoGemerkt);
    }
    if (!text) return abschliessen(k);
  }
  k.nachricht.text = (text ?? "").trim();
  if (!k.nachricht.text) {
    k.antworten.push(T.spracheUnverstaendlich);
    return abschliessen(k);
  }

  const erwartet = k.zustand.erwartet;

  // 2. Bestätigung der Zusammenfassung
  if (erwartet?.art === "bestaetigung" && istZustimmung(k.nachricht.text)) {
    await berichtBestaetigen(k, erwartet.berichtId);
    return abschliessen(k);
  }

  // 2b. Zusatzarbeit: Monteur bestätigt den Entwurf → Freigabe-Link. Erst dann geht etwas an den Kunden.
  if (erwartet?.art === "zusatz") {
    const z = await ladeZusatz(db, b, erwartet.zusatzId);
    if (istZustimmung(k.nachricht.text) && z.status === "entwurf") {
      const link = await zurFreigabe(db, z, `monteur:${k.mitarbeiter.id}`);
      const name = (await baustellenNamen(k, [z.baustelle_id]))[0];
      k.zustand.erwartet = null;
      k.antworten.push(T.zusatzLink(name.split(",")[0], link.url));
      await naechsterInWarteschlange(k);
      return abschliessen(k);
    }
    if (/^\s*(nein|abbrechen|verwerfen|doch nicht|vergiss es)\b/i.test(k.nachricht.text) && z.status === "entwurf") {
      await db.from("zusatzarbeiten").delete().eq("betrieb_id", b).eq("id", z.id).eq("status", "entwurf");
      k.zustand.erwartet = null;
      k.antworten.push(T.zusatzVerworfen);
      return abschliessen(k);
    }
  }

  // 2c. Änderung am letzten Eintrag: „ja“/„nein“ heißt, es bleibt wie es ist.
  if (erwartet?.art === "aenderung" && (istZustimmung(k.nachricht.text) || /^\s*(nein|passt|nichts|doch nicht|abbrechen)\b/i.test(k.nachricht.text))) {
    k.zustand.erwartet = null;
    k.antworten.push(T.aenderungAbgebrochen);
    return abschliessen(k);
  }

  // 3. Auswahl der Baustelle aus Vorschlägen
  if (erwartet?.art === "baustelle") {
    const wahl = await baustellenWahl(k, erwartet.optionen, k.nachricht.text);
    if (wahl) {
      k.zustand.erwartet = null;
      await vorgangVerarbeiten(k, { ...erwartet.vorgang, baustelle_kandidaten: [wahl] }, erwartet.nachrichtId, true);
      return abschliessen(k);
    }
  }

  // 4. KI-Auswertung
  const eingabe = await kiEingabe(k);
  let ergebnis;
  try {
    ergebnis = await aiProvider().auswerten(eingabe);
  } catch (e) {
    if (e instanceof KiUngueltig) {
      k.antworten.push(T.anBueroWeitergegeben);
      await abschliessen(k);
      throw e; // Auftrag als Fehler sichtbar machen
    }
    throw e;
  }
  if (ergebnis.beispiel) k.beispiel = true;
  const a = ergebnis.auswertung;

  switch (a.absicht) {
    case "kein_bezug":
      k.antworten.push(T.keinBezug(k.betrieb.name));
      break;
    case "unverstaendlich":
      k.antworten.push(T.unverstaendlich(a.unklar));
      break;
    case "frage_was_fehlt":
      await wasFehlt(k);
      break;
    case "frage_heute":
      await zeigeHeute(k);
      break;
    case "letzten_aendern":
      await letztenZeigen(k);
      break;
    case "korrektur": {
      const ez = k.zustand.erwartet;
      if (ez?.art === "zusatz") {
        // Korrektur am Entwurf der Zusatzarbeit (z. B. geschätzte Stunden)
        const z = await ladeZusatz(k.db, k.betrieb.id, ez.zusatzId);
        const std = a.korrekturen.find((x) => x.feld === "stunden" && x.neu_dauer_stunden !== null);
        if (std && z.status === "entwurf") {
          const neu = await zusatzEntwurfAendern(
            k.db,
            z,
            { titel: z.titel, grund: null, geschaetzte_stunden_genannt: std.neu_dauer_stunden, material_hinweis: null, schon_erledigt: false, zitat: std.zitat, unsicher: false },
            k.nachricht,
          );
          const name = (await baustellenNamen(k, [neu.baustelle_id]))[0];
          k.antworten.push(`Geändert.\n${zusatzEntwurfText(neu, name)}\n\n${T.zusatzFrage}`);
          break;
        }
      }
      const berichtId = await aktuellerBerichtId(k);
      if (!berichtId) {
        k.antworten.push(T.nichtsZumKorrigieren);
        break;
      }
      const bericht = await ladeBericht(k.db, k.betrieb.id, berichtId);
      for (const korr of a.korrekturen) {
        const r = await korrekturAnwenden(k.db, bericht, korr, k.nachricht);
        if (!r.ok) {
          k.antworten.push(r.hinweis ?? T.unverstaendlich(null));
          return abschliessen(k);
        }
      }
      // Neue Vorgänge in derselben Nachricht zusätzlich übernehmen
      for (const v of a.vorgaenge) await vorgangUebernehmen(k.db, bericht, v, k.nachricht, k.mitarbeiter, k.kollegen);
      await weiterMitBericht(k, berichtId, "Geändert.");
      break;
    }
    case "bericht":
    case "zusatzarbeit_vorher": {
      if (a.vorgaenge.length === 0) {
        k.antworten.push(T.unverstaendlich(null));
        break;
      }
      const [erster, ...rest] = a.vorgaenge;
      k.zustand.warteschlange.push(...rest.map((v) => ({ vorgang: v, nachrichtId: k.nachricht.id })));
      if (rest.length) k.antworten.push(T.mehrereBaustellen(a.vorgaenge.length));
      await vorgangVerarbeiten(k, erster, k.nachricht.id, false);
      break;
    }
  }
  return abschliessen(k);
}

async function vorgangVerarbeiten(k: Kontext, v: KiVorgang, nachrichtId: string, baustelleGewaehlt: boolean) {
  const erwartet = k.zustand.erwartet;

  // Antwort auf eine Rückfrage ohne Baustellennennung gehört zum offenen Bericht.
  if (!v.baustelle_hinweis && v.baustelle_kandidaten.length === 0 && erwartet && (erwartet.art === "angabe" || erwartet.art === "bestaetigung")) {
    const bericht = await ladeBericht(k.db, k.betrieb.id, erwartet.berichtId);
    if (bericht.status === "entwurf") {
      const nw = await vorgangUebernehmen(k.db, bericht, v, k.nachricht, k.mitarbeiter, k.kollegen);
      return weiterMitBericht(k, bericht.id, undefined, nw.rueckfragen);
    }
  }

  // Baustelle zuordnen
  const kandidaten = await gueltigeKandidaten(k, v);
  if (kandidaten.length !== 1 && !baustelleGewaehlt) {
    const optionen = kandidaten.length > 1 ? kandidaten.slice(0, 3) : await vorschlaege(k, v.baustelle_hinweis);
    if (optionen.length === 0) {
      k.antworten.push(T.keineBaustellen);
      return;
    }
    k.zustand.erwartet = { art: "baustelle", optionen, vorgang: v, nachrichtId };
    const namen = await baustellenNamen(k, optionen);
    k.antworten.push(T.welcheBaustelle(v.baustelle_hinweis, namen));
    return;
  }
  const baustelleId = kandidaten[0];

  if (v.art === "zusatzarbeit_vorher" && v.zusatzarbeit && !v.zusatzarbeit.schon_erledigt) {
    const quelle = nachrichtId === k.nachricht.id ? k.nachricht : await nachrichtText(k, nachrichtId);
    let z;
    if (erwartet?.art === "zusatz") {
      const alt = await ladeZusatz(k.db, k.betrieb.id, erwartet.zusatzId);
      if (alt.status === "entwurf" && alt.baustelle_id === baustelleId) z = await zusatzEntwurfAendern(k.db, alt, v.zusatzarbeit, quelle);
    }
    z ??= await zusatzEntwurfAnlegen(k.db, {
      betriebId: k.betrieb.id,
      baustelleId,
      mitarbeiterId: k.mitarbeiter.id,
      zusatz: v.zusatzarbeit,
      nachricht: quelle,
      fotos: fotosUebernehmen(k),
    });
    const name = (await baustellenNamen(k, [baustelleId]))[0];
    k.zustand.erwartet = { art: "zusatz", zusatzId: z.id };
    k.antworten.push(`${zusatzEntwurfText(z, name)}\n\n${T.zusatzFrage}`);
    return;
  }

  const heute = heuteIso();
  let bericht =
    (await offenenEntwurfFinden(k.db, k.betrieb.id, k.mitarbeiter.id, baustelleId, heute)) ??
    (await entwurfAnlegen(k.db, k.betrieb.id, k.mitarbeiter.id, baustelleId, heute, v.art === "tages" ? "tages" : "regie", nachrichtId));
  const quelle = nachrichtId === k.nachricht.id ? k.nachricht : await nachrichtText(k, nachrichtId);
  const nw = await vorgangUebernehmen(k.db, bericht, v, quelle, k.mitarbeiter, k.kollegen);
  for (const id of fotosUebernehmen(k)) await nachrichtVerknuepfen(k.db, k.betrieb.id, bericht.id, id);
  bericht = await ladeBericht(k.db, k.betrieb.id, bericht.id);
  return weiterMitBericht(k, bericht.id, undefined, nw.rueckfragen);
}

/** Fragt die nächste fehlende Angabe ab oder schickt die Zusammenfassung. */
async function weiterMitBericht(k: Kontext, berichtId: string, vorwort?: string, rueckfragen: string[] = []) {
  const bericht = await ladeBericht(k.db, k.betrieb.id, berichtId);
  const pos = await ladePositionen(k.db, k.betrieb.id, berichtId);
  if (rueckfragen.length) {
    k.zustand.erwartet = { art: "angabe", feld: "stunden", berichtId };
    k.antworten.push(`${rueckfragen[0]} ${T.frage.stunden}`);
    return;
  }
  const fehlt = fehlendeAngaben(bericht, pos, k.betrieb.pflichtfelder);
  if (fehlt.length) {
    const feld: Fehlend = fehlt[0];
    k.zustand.erwartet = { art: "angabe", feld, berichtId };
    k.antworten.push(vorwort ? `${vorwort} ${T.frage[feld]}` : T.frage[feld]);
    return;
  }
  if (bericht.status !== "entwurf") {
    // Änderung an bereits bestätigtem Bericht: neue Version, bei Unterschrift neue Unterschrift nötig.
    const akteur = `monteur:${k.mitarbeiter.id}`;
    const { version } = await versionAnlegen(k.db, k.betrieb.id, berichtId, akteur, "Korrektur per Nachricht", "bestaetigt");
    await nachAenderung(k.db, k.betrieb.id, berichtId, akteur);
    k.zustand.erwartet = null;
    let antwort = T.neueVersion(version, bericht.status === "unterschrieben");
    if (bericht.art === "regie") {
      const link = await unterschriftLinkAnlegen(k.db, k.betrieb.id, berichtId, akteur);
      const name = (await baustellenNamen(k, [bericht.baustelle_id]))[0];
      antwort += `\n\n${T.unterschriftLink(name.split(",")[0], link.url)}`;
    }
    k.antworten.push(antwort);
    return;
  }
  const baustelle = await baustellenNamen(k, [bericht.baustelle_id]);
  const freigabe = bericht.art === "regie" ? `\n${freigabeHinweis(await zusatzFuerBericht(k.db, bericht))}` : "";
  k.zustand.erwartet = { art: "bestaetigung", berichtId };
  k.antworten.push(`${vorwort ? `${vorwort}\n` : ""}${zusammenfassungText(bericht, baustelle[0], pos)}${freigabe}\n\n${T.bitteBestaetigen}`);
}

async function berichtBestaetigen(k: Kontext, berichtId: string) {
  // Mit der Bestätigung gelten markierte Werte als vom Monteur geprüft.
  await k.db.from("stunden").update({ unsicher: false }).eq("betrieb_id", k.betrieb.id).eq("bericht_id", berichtId);
  await k.db.from("material").update({ unsicher: false }).eq("betrieb_id", k.betrieb.id).eq("bericht_id", berichtId);
  await nachrichtVerknuepfen(k.db, k.betrieb.id, berichtId, k.nachricht.id);
  const akteur = `monteur:${k.mitarbeiter.id}`;
  await versionAnlegen(k.db, k.betrieb.id, berichtId, akteur, "Vom Monteur bestätigt", "bestaetigt");
  const bericht = await ladeBericht(k.db, k.betrieb.id, berichtId);
  await zusatzBeiBestaetigung(k.db, bericht, akteur);
  k.zustand.erwartet = null;
  let antwort = T.gespeichert;
  if (bericht.art === "regie") {
    // Der Monteur hat bestätigt, erst jetzt entsteht ein Link für den Kunden.
    const link = await unterschriftLinkAnlegen(k.db, k.betrieb.id, berichtId, akteur);
    const name = (await baustellenNamen(k, [bericht.baustelle_id]))[0];
    antwort += `\n\n${T.unterschriftLink(name.split(",")[0], link.url)}`;
  }
  k.antworten.push(antwort);
  await naechsterInWarteschlange(k);
}

/** Übernimmt heute geschickte, noch nicht zugeordnete Fotos (und leert die Liste). */
function fotosUebernehmen(k: Kontext): string[] {
  const heute = heuteIso();
  const ids = k.zustand.offeneFotos.filter((f) => f.datum === heute).map((f) => f.id);
  k.zustand.offeneFotos = [];
  return ids;
}

async function naechsterInWarteschlange(k: Kontext) {
  const naechster = k.zustand.warteschlange.shift();
  if (naechster) await vorgangVerarbeiten(k, naechster.vorgang, naechster.nachrichtId, false);
}

async function gueltigeKandidaten(k: Kontext, v: KiVorgang): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv")
    .in("id", v.baustelle_kandidaten.length ? v.baustelle_kandidaten : ["00000000-0000-0000-0000-000000000000"]);
  return (data ?? []).map((d) => d.id);
}

/** Bis zu drei Vorschläge: zuerst Namensähnlichkeit, dann zuletzt genutzte Baustellen. */
async function vorschlaege(k: Kontext, hinweis: string | null): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, suchbegriffe, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv");
  const liste = (data ?? []) as unknown as { id: string; bezeichnung: string; suchbegriffe: string[]; kunden: { name: string } }[];
  if (hinweis) {
    const woerter = normalisiere(hinweis).split(" ").filter((w) => w.length >= 4);
    const treffer = liste.filter((b) =>
      woerter.some((w) => normalisiere([b.bezeichnung, b.kunden.name, ...b.suchbegriffe].join(" ")).includes(w)),
    );
    if (treffer.length) return treffer.slice(0, 3).map((b) => b.id);
  }
  const { data: zuletzt } = await k.db
    .from("berichte")
    .select("baustelle_id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .order("erstellt_am", { ascending: false })
    .limit(10);
  const ids = [...new Set((zuletzt ?? []).map((z) => z.baustelle_id as string))];
  for (const b of liste) if (!ids.includes(b.id)) ids.push(b.id);
  return ids.slice(0, 3);
}

async function baustellenWahl(k: Kontext, optionen: string[], text: string): Promise<string | null> {
  const nr = /^\s*([1-3])\s*[.)]?\s*$/.exec(text);
  if (nr) return optionen[Number(nr[1]) - 1] ?? null;
  const namen = await baustellenNamen(k, optionen);
  const t = normalisiere(text);
  const idx = namen.findIndex((n) => normalisiere(n).split(" ").some((w) => w.length >= 4 && t.includes(w)));
  return idx >= 0 ? optionen[idx] : null;
}

async function baustellenNamen(k: Kontext, ids: string[]): Promise<string[]> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .in("id", ids);
  const map = new Map(
    ((data ?? []) as unknown as { id: string; bezeichnung: string; kunden: { name: string } }[]).map((b) => [
      b.id,
      `${b.kunden.name}, ${b.bezeichnung}`,
    ]),
  );
  return ids.map((id) => map.get(id) ?? "?");
}

async function kiEingabe(k: Kontext): Promise<KiEingabe> {
  const { data } = await k.db
    .from("baustellen")
    .select("id, bezeichnung, adresse, suchbegriffe, kunden(name)")
    .eq("betrieb_id", k.betrieb.id)
    .eq("status", "aktiv");
  const baustellen = ((data ?? []) as unknown as {
    id: string;
    bezeichnung: string;
    adresse: string | null;
    suchbegriffe: string[];
    kunden: { name: string };
  }[]).map((b) => ({ id: b.id, bezeichnung: b.bezeichnung, kunde: b.kunden.name, adresse: b.adresse, suchbegriffe: b.suchbegriffe }));

  let offenerEntwurf: string | null = null;
  let erwartetText: string | null = null;
  const e = k.zustand.erwartet;
  if (e?.art === "zusatz") {
    const z = await ladeZusatz(k.db, k.betrieb.id, e.zusatzId);
    offenerEntwurf = zusatzEntwurfText(z, (await baustellenNamen(k, [z.baustelle_id]))[0]);
    erwartetText = "Bestätigung oder Änderung der Zusatzarbeit (noch nicht begonnen)";
  } else if (e && e.art !== "baustelle") {
    const bericht = await ladeBericht(k.db, k.betrieb.id, e.berichtId);
    const pos = await ladePositionen(k.db, k.betrieb.id, e.berichtId);
    const name = (await baustellenNamen(k, [bericht.baustelle_id]))[0];
    offenerEntwurf = zusammenfassungText(bericht, name, pos);
    erwartetText =
      e.art === "bestaetigung"
        ? "Bestätigung oder Korrektur der Zusammenfassung"
        : e.art === "aenderung"
        ? "Korrektur am gezeigten letzten Bericht (Absicht korrektur)"
        : { taetigkeit: "Tätigkeit", stunden: "Arbeitszeit", material: "Material oder 'kein Material'" }[e.feld];
  }
  return {
    nachricht: k.nachricht.text,
    heute: heuteIso(),
    absenderName: k.mitarbeiter.name,
    baustellen,
    offenerEntwurf,
    erwartet: erwartetText,
  };
}

async function aktuellerBerichtId(k: Kontext): Promise<string | null> {
  const e = k.zustand.erwartet;
  if (e && (e.art === "angabe" || e.art === "bestaetigung" || e.art === "aenderung")) return e.berichtId;
  const { data } = await k.db
    .from("berichte")
    .select("id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .eq("datum", heuteIso())
    .order("aktualisiert_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

async function wasFehlt(k: Kontext) {
  const id = await aktuellerBerichtId(k);
  if (!id) {
    k.antworten.push(T.nichtsOffen);
    return;
  }
  const bericht: BerichtZeile = await ladeBericht(k.db, k.betrieb.id, id);
  const fehlt = fehlendeAngaben(bericht, await ladePositionen(k.db, k.betrieb.id, id), k.betrieb.pflichtfelder);
  if (!fehlt.length) {
    k.antworten.push(bericht.status === "entwurf" ? T.nurNochBestaetigen : T.nichtsFehlt);
    return;
  }
  k.zustand.erwartet = { art: "angabe", feld: fehlt[0], berichtId: id };
  k.antworten.push(T.frage[fehlt[0]]);
}

/** „Letzten Eintrag ändern“: zeigt den letzten Bericht des Monteurs (bis 14 Tage zurück) und fragt, was anders ist. */
async function letztenZeigen(k: Kontext) {
  const seit = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const { data } = await k.db
    .from("berichte")
    .select("id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .gte("datum", seit)
    .order("aktualisiert_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) {
    k.antworten.push(T.keinLetzterEintrag);
    return;
  }
  const bericht = await ladeBericht(k.db, k.betrieb.id, data.id);
  const name = (await baustellenNamen(k, [bericht.baustelle_id]))[0];
  const text = zusammenfassungText(bericht, name, await ladePositionen(k.db, k.betrieb.id, data.id));
  if (bericht.status === "uebergeben") {
    k.antworten.push(`${text}\n\n${T.schonUebergeben}`);
    return;
  }
  k.zustand.erwartet = { art: "aenderung", berichtId: data.id };
  k.antworten.push(`${T.letzterEintrag}\n${text}\n\n${T.wasAendern}`);
}

async function zeigeHeute(k: Kontext) {
  const { data } = await k.db
    .from("berichte")
    .select("id, status, baustelle_id")
    .eq("betrieb_id", k.betrieb.id)
    .eq("mitarbeiter_id", k.mitarbeiter.id)
    .eq("datum", heuteIso());
  if (!data?.length) {
    k.antworten.push(T.heuteLeer);
    return;
  }
  const namen = await baustellenNamen(k, data.map((d) => d.baustelle_id));
  k.antworten.push(
    ["Heute:", ...data.map((d, i) => `- ${namen[i]}: ${d.status === "entwurf" ? "noch offen" : "gespeichert"}`)].join("\n"),
  );
}

async function nachrichtText(k: Kontext, id: string) {
  const { data } = await k.db.from("nachrichten").select("id, text, transkript").eq("betrieb_id", k.betrieb.id).eq("id", id).single();
  return { id, text: (data?.text ?? data?.transkript ?? "") as string };
}

async function sprachdateiLaden(db: SupabaseClient, betriebId: string, nachrichtId: string, roh: Record<string, unknown> | null) {
  const { data: medium } = await db
    .from("medien")
    .select("speicher_pfad, mime")
    .eq("betrieb_id", betriebId)
    .eq("nachricht_id", nachrichtId)
    .eq("art", "sprache")
    .maybeSingle();
  const beispielTranskript = typeof roh?.beispiel_transkript === "string" ? roh.beispiel_transkript : undefined;
  const fachwoerter = await fachwoerterLaden(db, betriebId);
  if (!medium) return beispielTranskript ? { daten: new Uint8Array(), mime: "audio/ogg", dateiname: "beispiel.ogg", beispielTranskript } : null;
  const { data } = await db.storage.from("medien").download(medium.speicher_pfad);
  if (!data) return null;
  return {
    daten: new Uint8Array(await data.arrayBuffer()),
    mime: medium.mime,
    dateiname: medium.speicher_pfad.split("/").pop() ?? "audio",
    beispielTranskript,
    fachwoerter,
  };
}

/** Materialien, Kunden, Baustellen-Stichwörter und Mitarbeiter des Betriebs als Hilfe für die Spracherkennung. */
export async function fachwoerterLaden(db: SupabaseClient, betriebId: string): Promise<string[]> {
  const [{ data: mat }, { data: bs }, { data: ma }] = await Promise.all([
    db.from("materialliste").select("bezeichnung").eq("betrieb_id", betriebId).limit(60),
    db.from("baustellen").select("suchbegriffe, kunden(name)").eq("betrieb_id", betriebId).eq("status", "aktiv").limit(30),
    db.from("mitarbeiter").select("name").eq("betrieb_id", betriebId).eq("aktiv", true).limit(30),
  ]);
  const woerter = [
    ...(mat ?? []).map((m) => m.bezeichnung as string),
    ...(bs ?? []).flatMap((b) => [...((b.suchbegriffe as string[] | null) ?? []), (b.kunden as unknown as { name: string } | null)?.name ?? ""]),
    ...(ma ?? []).map((m) => (m.name as string).split(" ")[0]),
  ];
  return [...new Set(woerter.map((w) => w.trim()).filter((w) => w.length >= 2))].slice(0, 100);
}

/** Speichert den Gesprächszustand und verschickt die Antworten. */
async function abschliessen(k: Kontext) {
  const heute = heuteIso();
  if (k.antworten.length && k.zustand.kiHinweisAm !== heute) {
    k.antworten[0] = `${T.kiHinweis(k.betrieb.name)}\n\n${k.antworten[0]}`;
    k.zustand.kiHinweisAm = heute;
  }
  await k.db.from("gespraeche").upsert(
    {
      betrieb_id: k.betrieb.id,
      mitarbeiter_id: k.mitarbeiter.id,
      zustand: k.zustand,
      aktualisiert_am: new Date().toISOString(),
    },
    { onConflict: "mitarbeiter_id" },
  );
  await anMonteurSenden(k.db, {
    betriebId: k.betrieb.id,
    mitarbeiter: k.mitarbeiter,
    kanal: k.nachricht.kanal,
    texte: k.antworten,
    antwortAuf: k.nachricht.id,
    beispiel: k.beispiel,
  });
}
