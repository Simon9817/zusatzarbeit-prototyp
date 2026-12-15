import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/** Normalisierte eingehende Nachricht – gleich für Simulator und WhatsApp. */
export const EingangSchema = z.object({
  kanal: z.enum(["simulator", "whatsapp"]),
  anbieterId: z.string().min(1).max(200),
  von: z.string().regex(/^\+\d{8,15}$/),
  typ: z.enum(["text", "sprache", "bild"]),
  text: z.string().max(4000).nullable(),
  /** Nur für vorbereitete Demo-Sprachnachrichten im Beispielmodus. */
  beispielTranskript: z.string().max(4000).optional(),
});
export type Eingang = z.infer<typeof EingangSchema>;

export type EingangErgebnis =
  | { status: "angenommen"; nachrichtId: string; betriebId: string }
  | { status: "doppelt"; nachrichtId: string }
  | { status: "unbekannt" };

/**
 * Speichert die Originalnachricht und legt einen Verarbeitungsauftrag an.
 * Doppelte Zustellung (gleiche Anbieter-ID) wird erkannt und ignoriert.
 */
export async function nachrichtAnnehmen(db: SupabaseClient, e: Eingang): Promise<EingangErgebnis> {
  const { data: vorhanden } = await db
    .from("nachrichten")
    .select("id")
    .eq("kanal", e.kanal)
    .eq("anbieter_id", e.anbieterId)
    .maybeSingle();
  if (vorhanden) return { status: "doppelt", nachrichtId: vorhanden.id };

  const { data: ma } = await db.from("mitarbeiter").select("id, betrieb_id").eq("telefon", e.von).eq("aktiv", true).maybeSingle();
  if (!ma) return { status: "unbekannt" };

  const { data: n, error } = await db
    .from("nachrichten")
    .insert({
      betrieb_id: ma.betrieb_id,
      mitarbeiter_id: ma.id,
      richtung: "eingang",
      kanal: e.kanal,
      anbieter_id: e.anbieterId,
      gegenstelle: e.von,
      typ: e.typ,
      text: e.text,
      roh: e.beispielTranskript ? { beispiel_transkript: e.beispielTranskript } : null,
    })
    .select("id")
    .single();
  if (error) {
    // Gleichzeitige Doppelzustellung: eindeutiger Schlüssel hat gegriffen.
    if (error.code === "23505") {
      const { data } = await db.from("nachrichten").select("id").eq("kanal", e.kanal).eq("anbieter_id", e.anbieterId).single();
      return { status: "doppelt", nachrichtId: data!.id };
    }
    throw new Error("Nachricht konnte nicht gespeichert werden");
  }
  await db.from("verarbeitung_jobs").insert({ betrieb_id: ma.betrieb_id, nachricht_id: n.id, gegenstelle: e.von });
  return { status: "angenommen", nachrichtId: n.id, betriebId: ma.betrieb_id };
}
