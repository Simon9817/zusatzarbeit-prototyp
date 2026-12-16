import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { messagingProvider } from "@/lib/providers";
import { T } from "./texte";

export type Kanal = "simulator" | "whatsapp";

/**
 * Schickt Texte an einen Monteur und speichert sie als ausgehende Nachrichten.
 * Wird von der Verarbeitung und von Ereignissen außerhalb des Chats genutzt
 * (z. B. Kunde hat freigegeben).
 */
export async function anMonteurSenden(
  db: SupabaseClient,
  a: {
    betriebId: string;
    mitarbeiter: { id: string; telefon: string };
    kanal?: Kanal;
    texte: string[];
    antwortAuf: string | null;
    beispiel?: boolean;
    bezug?: Record<string, string>;
  },
) {
  const kanal = a.kanal ?? (await letzterKanal(db, a.betriebId, a.mitarbeiter.id));
  const messaging = messagingProvider(kanal);
  for (const text of a.texte) {
    const voll = a.beispiel ? `${text}\n\n${T.beispielKennzeichnung}` : text;
    const { anbieterId } = await messaging.senden({
      betriebId: a.betriebId,
      mitarbeiterId: a.mitarbeiter.id,
      an: a.mitarbeiter.telefon,
      text: voll,
      antwortAuf: a.antwortAuf,
    });
    await db.from("nachrichten").insert({
      betrieb_id: a.betriebId,
      mitarbeiter_id: a.mitarbeiter.id,
      richtung: "ausgang",
      kanal,
      anbieter_id: anbieterId,
      gegenstelle: a.mitarbeiter.telefon,
      typ: "text",
      text: voll,
      roh: { antwort_auf: a.antwortAuf, beispiel: Boolean(a.beispiel), ...(a.bezug ?? {}) },
    });
  }
}

async function letzterKanal(db: SupabaseClient, betriebId: string, mitarbeiterId: string): Promise<Kanal> {
  const { data } = await db
    .from("nachrichten")
    .select("kanal")
    .eq("betrieb_id", betriebId)
    .eq("mitarbeiter_id", mitarbeiterId)
    .eq("richtung", "eingang")
    .order("empfangen_am", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.kanal as Kanal | undefined) ?? "simulator";
}

export async function mitarbeiterLaden(db: SupabaseClient, betriebId: string, id: string | null) {
  if (!id) return null;
  const { data } = await db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", betriebId).eq("id", id).maybeSingle();
  return data as { id: string; name: string; telefon: string } | null;
}
