import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nachrichtVerarbeiten } from "./dialog";

/**
 * Arbeitet offene Aufträge ab, pro Absender in Eingangsreihenfolge.
 * Fehler werden am Auftrag gespeichert (ohne Nachrichteninhalt) und sind im
 * Büro sichtbar; dort kann der Auftrag erneut gestartet werden.
 */
export async function auftraegeAbarbeiten(db: SupabaseClient, maxAuftraege = 20): Promise<number> {
  let erledigt = 0;
  for (let i = 0; i < maxAuftraege; i++) {
    const { data, error } = await db.rpc("naechsten_job_holen");
    if (error) throw new Error("Auftragsliste nicht erreichbar");
    const job = (data as { id: string; nachricht_id: string; betrieb_id: string }[] | null)?.[0];
    if (!job) break;
    try {
      await nachrichtVerarbeiten(db, job.nachricht_id);
      await db
        .from("verarbeitung_jobs")
        .update({ status: "fertig", beendet_am: new Date().toISOString() })
        .eq("id", job.id);
    } catch (e) {
      const grund = e instanceof Error ? e.name + ": " + e.message.slice(0, 200) : "Unbekannter Fehler";
      await db.from("verarbeitung_jobs").update({ status: "fehler", fehler: grund, beendet_am: new Date().toISOString() }).eq("id", job.id);
      // Keine Inhalte loggen, nur die Auftrags-ID.
      console.error(`[verarbeitung] Auftrag ${job.id} fehlgeschlagen: ${e instanceof Error ? e.name : "Fehler"}`);
    }
    erledigt++;
  }
  return erledigt;
}
