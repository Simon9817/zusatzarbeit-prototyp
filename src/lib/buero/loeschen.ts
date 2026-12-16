import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Löschen je Kunde/Baustelle und Aufbewahrung.
 * Die Datenbankfunktionen löschen die Zeilen; die Dateien im Speicher
 * (Fotos, Sprachnachrichten, Unterschriften) entfernt diese Datei vorher,
 * weil nur hier die Pfade bekannt sind.
 * `db` ist immer der Service-Client; jede Abfrage filtert nach betrieb_id.
 */

async function nachrichtenDerBaustellen(db: SupabaseClient, betriebId: string, baustellen: string[]): Promise<string[]> {
  if (!baustellen.length) return [];
  const { data: berichte } = await db.from("berichte").select("id").eq("betrieb_id", betriebId).in("baustelle_id", baustellen);
  const berichtIds = (berichte ?? []).map((b) => b.id as string);
  const ids = new Set<string>();
  if (berichtIds.length) {
    const { data } = await db.from("bericht_nachrichten").select("nachricht_id").eq("betrieb_id", betriebId).in("bericht_id", berichtIds);
    for (const r of data ?? []) ids.add(r.nachricht_id as string);
  }
  const { data: zusatz } = await db
    .from("zusatzarbeiten")
    .select("quelle_nachricht_id, foto_nachrichten")
    .eq("betrieb_id", betriebId)
    .in("baustelle_id", baustellen);
  for (const z of zusatz ?? []) {
    if (z.quelle_nachricht_id) ids.add(z.quelle_nachricht_id as string);
    for (const f of (z.foto_nachrichten as string[]) ?? []) ids.add(f);
  }
  return [...ids];
}

/** Speicherpfade aller Dateien, die an den Baustellen hängen. */
export async function dateienDerBaustellen(db: SupabaseClient, betriebId: string, baustellen: string[]): Promise<string[]> {
  const pfade: string[] = [];
  const nachrichten = await nachrichtenDerBaustellen(db, betriebId, baustellen);
  for (let i = 0; i < nachrichten.length; i += 200) {
    const { data } = await db.from("medien").select("speicher_pfad").eq("betrieb_id", betriebId).in("nachricht_id", nachrichten.slice(i, i + 200));
    pfade.push(...(data ?? []).map((m) => m.speicher_pfad as string));
  }
  if (baustellen.length) {
    const { data: berichte } = await db.from("berichte").select("id").eq("betrieb_id", betriebId).in("baustelle_id", baustellen);
    const ids = (berichte ?? []).map((b) => b.id as string);
    if (ids.length) {
      const { data } = await db.from("unterschriften").select("bild_pfad").eq("betrieb_id", betriebId).in("bericht_id", ids);
      pfade.push(...(data ?? []).map((u) => u.bild_pfad as string | null).filter((p): p is string => !!p));
    }
  }
  return pfade.filter((p) => p.startsWith(`${betriebId}/`));
}

export async function dateienEntfernen(db: SupabaseClient, pfade: string[]) {
  for (let i = 0; i < pfade.length; i += 100) {
    const { error } = await db.storage.from("medien").remove(pfade.slice(i, i + 100));
    if (error) throw new Error("Dateien konnten nicht gelöscht werden");
  }
}

/**
 * Wendet die eingestellte Aufbewahrungsfrist an. Gibt die Zahl der gelöschten
 * Einträge zurück (Berichte, Zusatzarbeiten, Nachrichten, Protokoll).
 */
export async function aufbewahrungAnwenden(db: SupabaseClient, betriebId: string): Promise<number> {
  const { data: b } = await db.from("betriebe").select("aufbewahrung_tage").eq("id", betriebId).single();
  if (!b) return 0;
  const grenze = new Date(Date.now() - (b.aufbewahrung_tage as number) * 86400000);
  const grenzeIso = grenze.toISOString();
  const pfade: string[] = [];
  const { data: medien } = await db
    .from("medien")
    .select("speicher_pfad, nachrichten!inner(empfangen_am)")
    .eq("betrieb_id", betriebId)
    .lt("nachrichten.empfangen_am", grenzeIso);
  pfade.push(...(medien ?? []).map((m) => m.speicher_pfad as string));
  const { data: alteBerichte } = await db.from("berichte").select("id").eq("betrieb_id", betriebId).lt("datum", grenzeIso.slice(0, 10));
  const ids = (alteBerichte ?? []).map((x) => x.id as string);
  if (ids.length) {
    const { data } = await db.from("unterschriften").select("bild_pfad").eq("betrieb_id", betriebId).in("bericht_id", ids);
    pfade.push(...(data ?? []).map((u) => u.bild_pfad as string | null).filter((p): p is string => !!p));
  }
  await dateienEntfernen(db, pfade.filter((p) => p.startsWith(`${betriebId}/`)));
  const { data, error } = await db.rpc("aufbewahrung_anwenden", { p_betrieb_id: betriebId });
  if (error) throw new Error("Aufbewahrung konnte nicht angewendet werden");
  return (data as number) ?? 0;
}
