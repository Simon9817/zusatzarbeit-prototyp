import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fotoBereinigen } from "./fotos";

/**
 * Legt ein Foto oder eine Sprachnachricht zu einer angenommenen Nachricht ab.
 * Gleich für Simulator und WhatsApp. Fotos werden vorher von Standort und
 * anderen Metadaten befreit. Wirft einen Fehler, wenn ein Foto nicht lesbar ist.
 */
export async function medienAblegen(
  admin: SupabaseClient,
  a: { betriebId: string; nachrichtId: string; art: "foto" | "sprache"; daten: Uint8Array; mime: string },
): Promise<void> {
  if (a.art === "foto") {
    const bereinigt = await fotoBereinigen(a.daten);
    const pfad = `${a.betriebId}/fotos/${a.nachrichtId}.jpg`;
    await admin.storage.from("medien").upload(pfad, bereinigt, { contentType: "image/jpeg" });
    await admin.from("medien").insert({
      betrieb_id: a.betriebId,
      nachricht_id: a.nachrichtId,
      art: "foto",
      speicher_pfad: pfad,
      mime: "image/jpeg",
      groesse_bytes: bereinigt.length,
      standort_entfernt: true,
    });
    return;
  }
  const endung = a.mime.includes("ogg") ? "ogg" : a.mime.includes("mp4") || a.mime.includes("m4a") ? "m4a" : a.mime.includes("mpeg") ? "mp3" : "webm";
  const pfad = `${a.betriebId}/sprache/${a.nachrichtId}.${endung}`;
  await admin.storage.from("medien").upload(pfad, a.daten, { contentType: a.mime });
  await admin.from("medien").insert({
    betrieb_id: a.betriebId,
    nachricht_id: a.nachrichtId,
    art: "sprache",
    speicher_pfad: pfad,
    mime: a.mime,
    groesse_bytes: a.daten.length,
  });
}
