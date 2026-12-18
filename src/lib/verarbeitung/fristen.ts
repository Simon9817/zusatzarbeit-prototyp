import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { keineAntwort, ladeZusatz } from "./zusatz";

/**
 * Setzt offene Freigaben nach Ablauf der Frist des Betriebs auf „keine Antwort“.
 * Der Monteur bekommt Bescheid, das Büro sieht es unter „Heute“.
 * Gibt die Zahl der geänderten Zusatzarbeiten zurück.
 */
export async function fristenPruefen(db: SupabaseClient, jetzt = new Date()): Promise<number> {
  const { data: betriebe } = await db.from("betriebe").select("id, freigabe_frist_stunden").gt("freigabe_frist_stunden", 0);
  let anzahl = 0;
  for (const b of betriebe ?? []) {
    const grenze = new Date(jetzt.getTime() - b.freigabe_frist_stunden * 3_600_000).toISOString();
    const { data: faellig } = await db
      .from("zusatzarbeiten")
      .select("id")
      .eq("betrieb_id", b.id)
      .eq("status", "beim_kunden")
      .lt("freigabe_angefragt_am", grenze)
      .limit(50);
    for (const z of faellig ?? []) {
      try {
        await keineAntwort(db, await ladeZusatz(db, b.id, z.id), "system:frist");
        anzahl++;
      } catch (e) {
        console.error(`[fristen] Zusatzarbeit ${z.id}: ${e instanceof Error ? e.name : "Fehler"}`);
      }
    }
  }
  return anzahl;
}
