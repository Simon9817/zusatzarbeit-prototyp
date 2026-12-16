import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Listet alle Dateipfade unter einem Ordner im Speicher (rekursiv). */
export async function dateienUnter(db: SupabaseClient, ordner: string): Promise<string[]> {
  const pfade: string[] = [];
  const offen = [ordner.replace(/\/$/, "")];
  while (offen.length) {
    const o = offen.pop()!;
    for (let seite = 0; ; seite++) {
      const { data, error } = await db.storage.from("medien").list(o, { limit: 1000, offset: seite * 1000 });
      if (error || !data?.length) break;
      for (const e of data) {
        // Ordner haben keine id
        if (e.id === null) offen.push(`${o}/${e.name}`);
        else pfade.push(`${o}/${e.name}`);
      }
      if (data.length < 1000) break;
    }
  }
  return pfade;
}

/** Entfernt alle Dateien eines Betriebs (Pfade beginnen immer mit der betrieb_id). */
export async function betriebsDateienEntfernen(db: SupabaseClient, betriebId: string) {
  const pfade = await dateienUnter(db, betriebId);
  for (let i = 0; i < pfade.length; i += 100) await db.storage.from("medien").remove(pfade.slice(i, i + 100));
  return pfade.length;
}
