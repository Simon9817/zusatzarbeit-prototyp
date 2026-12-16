import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KiKorrektur, KiVorgang } from "@/lib/ki/schema";
import { berechneDauer, minutenAlsText, summeMinuten, datumDeutsch } from "@/lib/domain/zeit";
import { zahlBelegt, zitatBelegt, zahlenImText, normalisiere } from "@/lib/domain/zahlen";
import { inhaltsHash } from "@/lib/domain/hash";
import { pruefeBerichtUebergang, type BerichtStatus } from "@/lib/domain/zustaende";

export type Pflichtfelder = { taetigkeit: boolean; stunden: boolean; material_abfragen: boolean };

export type BerichtZeile = {
  id: string;
  betrieb_id: string;
  baustelle_id: string;
  mitarbeiter_id: string | null;
  art: "regie" | "tages";
  datum: string;
  status: BerichtStatus;
  version: number;
  taetigkeit: string | null;
  taetigkeit_quelle_id: string | null;
  taetigkeit_zitat: string | null;
  behinderung: string | null;
  material_keins: boolean;
};

export type StundenZeile = {
  id: string;
  mitarbeiter_id: string | null;
  mitarbeiter_name: string | null;
  datum: string;
  von: string | null;
  bis: string | null;
  pause_minuten: number | null;
  dauer_minuten: number;
  quelle_nachricht_id: string | null;
  quelle_zitat: string | null;
  unsicher: boolean;
};

export type MaterialZeile = {
  id: string;
  bezeichnung: string;
  menge: number | null;
  einheit: string | null;
  quelle_nachricht_id: string | null;
  quelle_zitat: string | null;
  unsicher: boolean;
};

export type Nachweis = {
  /** Werte, die verworfen wurden, weil sie nicht in der Nachricht belegt sind. */
  verworfen: string[];
  /** Angaben, die eine Rückfrage brauchen, z. B. widersprüchliche Zeiten. */
  rueckfragen: string[];
};

type Mitarbeiter = { id: string; name: string };

export async function ladeBericht(db: SupabaseClient, betriebId: string, berichtId: string) {
  const { data, error } = await db
    .from("berichte")
    .select("*")
    .eq("betrieb_id", betriebId)
    .eq("id", berichtId)
    .single();
  if (error) throw new Error("Bericht nicht gefunden");
  return data as BerichtZeile;
}

export async function ladePositionen(db: SupabaseClient, betriebId: string, berichtId: string) {
  const [s, m] = await Promise.all([
    db.from("stunden").select("*").eq("betrieb_id", betriebId).eq("bericht_id", berichtId).order("erstellt_am"),
    db.from("material").select("*").eq("betrieb_id", betriebId).eq("bericht_id", berichtId).order("erstellt_am"),
  ]);
  if (s.error || m.error) throw new Error("Positionen konnten nicht geladen werden");
  return { stunden: s.data as StundenZeile[], material: m.data as MaterialZeile[] };
}

export async function offenenEntwurfFinden(
  db: SupabaseClient,
  betriebId: string,
  mitarbeiterId: string,
  baustelleId: string,
  datum: string,
): Promise<BerichtZeile | null> {
  const { data } = await db
    .from("berichte")
    .select("*")
    .eq("betrieb_id", betriebId)
    .eq("mitarbeiter_id", mitarbeiterId)
    .eq("baustelle_id", baustelleId)
    .eq("datum", datum)
    .eq("status", "entwurf")
    .order("erstellt_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as BerichtZeile | null) ?? null;
}

export async function entwurfAnlegen(
  db: SupabaseClient,
  betriebId: string,
  mitarbeiterId: string,
  baustelleId: string,
  datum: string,
  art: "regie" | "tages",
  quelleId: string,
): Promise<BerichtZeile> {
  const { data, error } = await db
    .from("berichte")
    .insert({
      betrieb_id: betriebId,
      mitarbeiter_id: mitarbeiterId,
      baustelle_id: baustelleId,
      datum,
      art,
      baustelle_quelle_id: quelleId,
    })
    .select("*")
    .single();
  if (error) throw new Error("Entwurf konnte nicht angelegt werden");
  await ereignis(db, betriebId, "angelegt", "bericht", data.id, "bot", {});
  return data as BerichtZeile;
}

export async function nachrichtVerknuepfen(db: SupabaseClient, betriebId: string, berichtId: string, nachrichtId: string) {
  await db
    .from("bericht_nachrichten")
    .upsert({ betrieb_id: betriebId, bericht_id: berichtId, nachricht_id: nachrichtId }, { ignoreDuplicates: true });
}

/** Prüft eine Uhrzeit gegen das Zitat ("halb elf" belegt 10:30). */
export function uhrzeitBelegt(hhmm: string, zitat: string): boolean {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const zahlen = zahlenImText(zitat);
  if (zahlen.includes(h) || zahlen.includes(h % 12) || zahlen.includes(h + 12)) {
    if (min === 0 || zahlen.includes(min)) return true;
  }
  const naechste = (h % 12) + 1;
  if (min === 30 && /halb/i.test(zitat) && (zahlen.includes(naechste) || zahlen.includes(h + 1))) return true;
  if (min === 15 && /viertel nach/i.test(zitat) && (zahlen.includes(h) || zahlen.includes(h % 12))) return true;
  if (min === 45 && /dreiviertel|viertel vor/i.test(zitat) && (zahlen.includes(naechste) || zahlen.includes(h + 1))) return true;
  return false;
}

/**
 * Übernimmt einen ausgewerteten Vorgang in den Entwurf.
 * - Jede Angabe muss mit ihrem Zitat in der Nachricht stehen, sonst wird sie verworfen.
 * - Zahlen, die nicht im Zitat stehen, werden verworfen (nicht geraten).
 * - Gleiches Material wird ersetzt statt doppelt angelegt.
 */
export async function vorgangUebernehmen(
  db: SupabaseClient,
  bericht: BerichtZeile,
  vorgang: KiVorgang,
  nachricht: { id: string; text: string },
  absender: Mitarbeiter,
  kollegen: Mitarbeiter[],
): Promise<Nachweis> {
  const n: Nachweis = { verworfen: [], rueckfragen: [] };
  const b = bericht.betrieb_id;
  const belegt = (zitat: string) => zitatBelegt(zitat, nachricht.text);

  if (vorgang.taetigkeit) {
    if (belegt(vorgang.taetigkeit.zitat)) {
      const neu = bericht.taetigkeit && bericht.taetigkeit !== vorgang.taetigkeit.text
        ? `${bericht.taetigkeit}; ${vorgang.taetigkeit.text}`
        : vorgang.taetigkeit.text;
      await db
        .from("berichte")
        .update({
          taetigkeit: neu,
          taetigkeit_quelle_id: nachricht.id,
          taetigkeit_zitat: vorgang.taetigkeit.zitat,
          aktualisiert_am: new Date().toISOString(),
        })
        .eq("betrieb_id", b)
        .eq("id", bericht.id);
    } else n.verworfen.push("Tätigkeit");
  }

  if (vorgang.behinderung && belegt(vorgang.behinderung.zitat)) {
    await db
      .from("berichte")
      .update({ behinderung: vorgang.behinderung.text, behinderung_quelle_id: nachricht.id })
      .eq("betrieb_id", b)
      .eq("id", bericht.id);
  }

  for (const s of vorgang.stunden) {
    if (!belegt(s.zitat)) {
      n.verworfen.push("Arbeitszeit");
      continue;
    }
    const von = s.von && uhrzeitBelegt(s.von, s.zitat) ? s.von : null;
    const bis = s.bis && uhrzeitBelegt(s.bis, s.zitat) ? s.bis : null;
    if ((s.von && !von) || (s.bis && !bis)) n.verworfen.push("Uhrzeit");
    const dauer = s.dauer_stunden_genannt !== null && zahlBelegt(s.dauer_stunden_genannt, s.zitat) ? s.dauer_stunden_genannt : null;
    const pauseGenannt = s.pause_minuten_genannt;
    const pause =
      pauseGenannt !== null && (zahlBelegt(pauseGenannt, nachricht.text) || (pauseGenannt === 30 && /halbe/i.test(nachricht.text)))
        ? pauseGenannt
        : null;
    const r = berechneDauer({ von, bis, dauerStunden: dauer, pauseMinuten: pause });
    if (!r.ok) {
      if (r.grund === "widerspruch") n.rueckfragen.push("Die Uhrzeiten und die genannte Dauer passen nicht zusammen.");
      continue;
    }
    let mitarbeiterId: string | null = absender.id;
    let name = absender.name;
    if (s.person) {
      const k = kollegen.find((m) => normalisiere(m.name).split(" ")[0] === normalisiere(s.person!).split(" ")[0]);
      mitarbeiterId = k?.id ?? null;
      name = k?.name ?? s.person;
    }
    // Korrektur statt Dublette: gleiche Person am gleichen Tag im gleichen Bericht wird ersetzt.
    await db
      .from("stunden")
      .delete()
      .eq("betrieb_id", b)
      .eq("bericht_id", bericht.id)
      .eq("mitarbeiter_name", name);
    await db.from("stunden").insert({
      betrieb_id: b,
      bericht_id: bericht.id,
      mitarbeiter_id: mitarbeiterId,
      mitarbeiter_name: name,
      datum: bericht.datum,
      von: r.von,
      bis: r.bis,
      pause_minuten: r.pauseMinuten,
      dauer_minuten: r.dauerMinuten,
      quelle_nachricht_id: nachricht.id,
      quelle_zitat: s.zitat,
      unsicher: s.unsicher || (s.person !== null && mitarbeiterId === null),
    });
  }

  const { data: vorhanden } = await db
    .from("material")
    .select("id, bezeichnung")
    .eq("betrieb_id", b)
    .eq("bericht_id", bericht.id);
  for (const m of vorgang.material) {
    if (!belegt(m.zitat)) {
      n.verworfen.push(`Material ${m.bezeichnung}`);
      continue;
    }
    const menge = m.menge !== null && zahlBelegt(m.menge, m.zitat) ? m.menge : null;
    if (m.menge !== null && menge === null) n.verworfen.push(`Menge ${m.bezeichnung}`);
    const gleich = (vorhanden ?? []).find((v) => normalisiere(v.bezeichnung) === normalisiere(m.bezeichnung));
    const zeile = {
      betrieb_id: b,
      bericht_id: bericht.id,
      bezeichnung: m.bezeichnung,
      menge,
      einheit: m.einheit,
      quelle_nachricht_id: nachricht.id,
      quelle_zitat: m.zitat,
      unsicher: m.unsicher || menge === null || m.einheit === null,
    };
    if (gleich) await db.from("material").update(zeile).eq("betrieb_id", b).eq("id", gleich.id);
    else await db.from("material").insert(zeile);
  }

  if (vorgang.kein_material) {
    await db.from("berichte").update({ material_keins: true }).eq("betrieb_id", b).eq("id", bericht.id);
  }
  await nachrichtVerknuepfen(db, b, bericht.id, nachricht.id);
  return n;
}

/** Korrekturen ersetzen Werte. Sie legen keine neuen Einträge an. */
export async function korrekturAnwenden(
  db: SupabaseClient,
  bericht: BerichtZeile,
  k: KiKorrektur,
  nachricht: { id: string; text: string },
): Promise<{ ok: boolean; hinweis?: string }> {
  const b = bericht.betrieb_id;
  if (!zitatBelegt(k.zitat, nachricht.text)) return { ok: false, hinweis: "Korrektur nicht eindeutig" };
  const { stunden, material } = await ladePositionen(db, b, bericht.id);

  if (k.feld === "material") {
    let ziel: MaterialZeile | undefined;
    if (k.bezeichnung) ziel = material.find((m) => normalisiere(m.bezeichnung).includes(normalisiere(k.bezeichnung!)));
    if (!ziel && k.neue_einheit) ziel = material.filter((m) => m.einheit === k.neue_einheit).at(-1);
    if (!ziel && material.length === 1) ziel = material[0];
    if (!ziel) return { ok: false, hinweis: "Welches Material meinst du?" };
    if (k.entfernen) {
      await db.from("material").delete().eq("betrieb_id", b).eq("id", ziel.id);
    } else {
      if (k.neue_menge === null || !zahlBelegt(k.neue_menge, k.zitat)) return { ok: false, hinweis: "Welche Menge stimmt?" };
      await db
        .from("material")
        .update({
          menge: k.neue_menge,
          einheit: k.neue_einheit ?? ziel.einheit,
          quelle_nachricht_id: nachricht.id,
          quelle_zitat: k.zitat,
          unsicher: false,
        })
        .eq("betrieb_id", b)
        .eq("id", ziel.id);
    }
  } else if (k.feld === "stunden") {
    const ziel = stunden[0];
    if (!ziel) return { ok: false, hinweis: "Es gibt noch keine Zeiten zum Ändern." };
    const von = k.neu_von && uhrzeitBelegt(k.neu_von, k.zitat) ? k.neu_von : null;
    const bis = k.neu_bis && uhrzeitBelegt(k.neu_bis, k.zitat) ? k.neu_bis : null;
    const dauer = k.neu_dauer_stunden !== null && zahlBelegt(k.neu_dauer_stunden, k.zitat) ? k.neu_dauer_stunden : null;
    const r = berechneDauer({
      von: von ?? (dauer === null ? ziel.von?.slice(0, 5) ?? null : null),
      bis: bis ?? (dauer === null ? ziel.bis?.slice(0, 5) ?? null : null),
      dauerStunden: dauer,
      pauseMinuten: ziel.pause_minuten,
    });
    if (!r.ok) return { ok: false, hinweis: "Wie lange hast du gearbeitet?" };
    await db
      .from("stunden")
      .update({
        von: r.von,
        bis: r.bis,
        dauer_minuten: r.dauerMinuten,
        quelle_nachricht_id: nachricht.id,
        quelle_zitat: k.zitat,
        unsicher: false,
      })
      .eq("betrieb_id", b)
      .eq("id", ziel.id);
  } else if (k.feld === "taetigkeit") {
    if (!k.neuer_text) return { ok: false, hinweis: "Was hast du gemacht?" };
    await db
      .from("berichte")
      .update({ taetigkeit: k.neuer_text, taetigkeit_quelle_id: nachricht.id, taetigkeit_zitat: k.zitat })
      .eq("betrieb_id", b)
      .eq("id", bericht.id);
  } else {
    return { ok: false, hinweis: "Baustelle ändern geht im Büro." };
  }
  await nachrichtVerknuepfen(db, b, bericht.id, nachricht.id);
  return { ok: true };
}

export type Fehlend = "taetigkeit" | "stunden" | "material";

export function fehlendeAngaben(
  bericht: BerichtZeile,
  pos: { stunden: StundenZeile[]; material: MaterialZeile[] },
  pflicht: Pflichtfelder,
): Fehlend[] {
  const f: Fehlend[] = [];
  if (pflicht.taetigkeit && !bericht.taetigkeit) f.push("taetigkeit");
  if (pflicht.stunden && pos.stunden.length === 0) f.push("stunden");
  if (pflicht.material_abfragen && pos.material.length === 0 && !bericht.material_keins) f.push("material");
  return f;
}

export function mengeText(m: { menge: number | null; einheit: string | null }) {
  const menge = m.menge === null ? "?" : m.menge.toLocaleString("de-DE");
  return `${menge}${m.einheit ? ` ${m.einheit}` : ""}`;
}

/** Kurze Zusammenfassung für den Monteur. Unsichere Werte mit "(?)". */
export function zusammenfassungText(
  bericht: BerichtZeile,
  baustelle: string,
  pos: { stunden: StundenZeile[]; material: MaterialZeile[] },
): string {
  const z: string[] = [];
  z.push(`Regiebericht ${baustelle}, ${datumDeutsch(bericht.datum)}`);
  if (bericht.taetigkeit) z.push(`Arbeit: ${bericht.taetigkeit}`);
  for (const s of pos.stunden) {
    const zeit = s.von && s.bis ? `${s.von.slice(0, 5)}–${s.bis.slice(0, 5)}` : "";
    const pause = s.pause_minuten ? `, ${s.pause_minuten} Min. Pause` : "";
    z.push(`Zeit ${s.mitarbeiter_name ?? ""}: ${zeit}${zeit ? " = " : ""}${minutenAlsText(s.dauer_minuten)}${pause}${s.unsicher ? " (?)" : ""}`);
  }
  if (pos.stunden.length > 1) z.push(`Summe: ${minutenAlsText(summeMinuten(pos.stunden))}`);
  if (pos.material.length) {
    z.push("Material:");
    for (const m of pos.material) z.push(`- ${mengeText(m)} ${m.bezeichnung}${m.unsicher ? " (?)" : ""}`);
  } else if (bericht.material_keins) z.push("Material: keins");
  if (bericht.behinderung) z.push(`Behinderung: ${bericht.behinderung}`);
  return z.join("\n");
}

export type BerichtInhalt = {
  bericht_id: string;
  art: string;
  datum: string;
  betrieb: string;
  kunde: string;
  baustelle: string;
  adresse: string | null;
  monteur: string | null;
  taetigkeit: string | null;
  behinderung: string | null;
  stunden: { name: string | null; von: string | null; bis: string | null; pause_minuten: number | null; dauer_minuten: number }[];
  summe_minuten: number;
  material: { bezeichnung: string; menge: number | null; einheit: string | null }[];
  material_keins: boolean;
  /** Speicherpfade der Fotos (ohne Standortdaten). Ältere Versionen haben das Feld nicht. */
  fotos?: string[];
};

export async function berichtFotos(db: SupabaseClient, betriebId: string, berichtId: string) {
  const { data: verkn } = await db.from("bericht_nachrichten").select("nachricht_id").eq("betrieb_id", betriebId).eq("bericht_id", berichtId);
  const ids = (verkn ?? []).map((v) => v.nachricht_id as string);
  // Fotos der zugehörigen Zusatzarbeit (z. B. Zustand vorher) gehören dazu.
  const { data: zusatz } = await db.from("zusatzarbeiten").select("foto_nachrichten").eq("betrieb_id", betriebId).eq("bericht_id", berichtId);
  for (const z of zusatz ?? []) for (const id of (z.foto_nachrichten as string[]) ?? []) if (!ids.includes(id)) ids.push(id);
  if (!ids.length) return [] as { id: string; pfad: string; nachricht_id: string }[];
  const { data } = await db
    .from("medien")
    .select("id, speicher_pfad, nachricht_id, erstellt_am")
    .eq("betrieb_id", betriebId)
    .eq("art", "foto")
    .in("nachricht_id", ids)
    .order("erstellt_am");
  return (data ?? []).map((m) => ({ id: m.id as string, pfad: m.speicher_pfad as string, nachricht_id: m.nachricht_id as string }));
}

export async function inhaltErstellen(db: SupabaseClient, betriebId: string, berichtId: string): Promise<BerichtInhalt> {
  const { data, error } = await db
    .from("berichte")
    .select("*, baustellen(bezeichnung, adresse, kunden(name)), mitarbeiter(name), betriebe(name)")
    .eq("betrieb_id", betriebId)
    .eq("id", berichtId)
    .single();
  if (error || !data) throw new Error("Bericht nicht gefunden");
  const pos = await ladePositionen(db, betriebId, berichtId);
  const bs = data.baustellen as unknown as { bezeichnung: string; adresse: string | null; kunden: { name: string } };
  return {
    bericht_id: data.id,
    art: data.art,
    datum: data.datum,
    betrieb: (data.betriebe as unknown as { name: string }).name,
    kunde: bs.kunden.name,
    baustelle: bs.bezeichnung,
    adresse: bs.adresse,
    monteur: (data.mitarbeiter as unknown as { name: string } | null)?.name ?? null,
    taetigkeit: data.taetigkeit,
    behinderung: data.behinderung,
    stunden: pos.stunden.map((s) => ({
      name: s.mitarbeiter_name,
      von: s.von?.slice(0, 5) ?? null,
      bis: s.bis?.slice(0, 5) ?? null,
      pause_minuten: s.pause_minuten,
      dauer_minuten: s.dauer_minuten,
    })),
    summe_minuten: summeMinuten(pos.stunden),
    material: pos.material.map((m) => ({ bezeichnung: m.bezeichnung, menge: m.menge === null ? null : Number(m.menge), einheit: m.einheit })),
    material_keins: data.material_keins,
    fotos: (await berichtFotos(db, betriebId, berichtId)).map((f) => f.pfad),
  };
}

/**
 * Legt eine neue, unveränderliche Version an und setzt den Status.
 * Nach einer Unterschrift führt jede Änderung zu einer neuen Version, die
 * erneut unterschrieben werden muss; alte Unterschriften bleiben erhalten.
 */
export async function versionAnlegen(
  db: SupabaseClient,
  betriebId: string,
  berichtId: string,
  akteur: string,
  grund: string,
  neuerStatus: BerichtStatus,
): Promise<{ version: number; hash: string }> {
  const bericht = await ladeBericht(db, betriebId, berichtId);
  pruefeBerichtUebergang(bericht.status, neuerStatus);
  const inhalt = await inhaltErstellen(db, betriebId, berichtId);
  const hash = inhaltsHash(inhalt);
  const version = bericht.version + 1;
  const { error } = await db.from("bericht_versionen").insert({
    betrieb_id: betriebId,
    bericht_id: berichtId,
    version,
    inhalt,
    hash,
    erstellt_von: akteur,
    grund,
  });
  if (error) throw new Error("Version konnte nicht gespeichert werden");
  await db
    .from("berichte")
    .update({ status: neuerStatus, version, aktualisiert_am: new Date().toISOString() })
    .eq("betrieb_id", betriebId)
    .eq("id", berichtId);
  await ereignis(db, betriebId, "version", "bericht", berichtId, akteur, { version, status: neuerStatus, hash });
  return { version, hash };
}

export async function statusSetzen(
  db: SupabaseClient,
  betriebId: string,
  berichtId: string,
  neu: BerichtStatus,
  akteur: string,
) {
  const bericht = await ladeBericht(db, betriebId, berichtId);
  pruefeBerichtUebergang(bericht.status, neu);
  await db.from("berichte").update({ status: neu }).eq("betrieb_id", betriebId).eq("id", berichtId);
  await ereignis(db, betriebId, "status", "bericht", berichtId, akteur, { von: bericht.status, nach: neu });
}

export async function ereignis(
  db: SupabaseClient,
  betriebId: string,
  art: string,
  objektTyp: string,
  objektId: string,
  akteur: string,
  daten: Record<string, unknown>,
) {
  await db.from("ereignisse").insert({ betrieb_id: betriebId, art, objekt_typ: objektTyp, objekt_id: objektId, akteur, daten });
}
