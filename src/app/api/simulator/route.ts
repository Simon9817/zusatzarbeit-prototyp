import { after } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { nutzerDb } from "@/lib/db/server";
import { adminDb } from "@/lib/db/admin";
import { nachrichtAnnehmen } from "@/lib/verarbeitung/eingang";
import { auftraegeAbarbeiten } from "@/lib/verarbeitung/worker";

const Formular = z.object({
  mitarbeiterId: z.string().uuid(),
  typ: z.enum(["text", "sprache"]),
  text: z.string().max(4000).optional(),
  beispielTranskript: z.string().max(4000).optional(),
  /** Optional: gleiche ID zweimal senden simuliert doppelte Zustellung. */
  anbieterId: z.string().max(100).optional(),
});

/**
 * Simulator-Eingang. Nur für angemeldete Büro-Nutzer und nur für Mitarbeiter
 * des eigenen Betriebs. Danach exakt derselbe Weg wie bei WhatsApp.
 */
export async function POST(request: Request) {
  const db = await nutzerDb();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return Response.json({ fehler: "Nicht angemeldet" }, { status: 401 });

  const form = await request.formData();
  const eingabe = Formular.safeParse({
    mitarbeiterId: form.get("mitarbeiterId"),
    typ: form.get("typ"),
    text: form.get("text") ?? undefined,
    beispielTranskript: form.get("beispielTranskript") ?? undefined,
    anbieterId: form.get("anbieterId") ?? undefined,
  });
  if (!eingabe.success) return Response.json({ fehler: "Ungültige Eingabe" }, { status: 400 });

  // RLS: findet nur Mitarbeiter des eigenen Betriebs.
  const { data: ma } = await db.from("mitarbeiter").select("id, telefon, betrieb_id").eq("id", eingabe.data.mitarbeiterId).maybeSingle();
  if (!ma) return Response.json({ fehler: "Mitarbeiter nicht gefunden" }, { status: 404 });

  const audio = form.get("audio");
  const admin = adminDb();
  const ergebnis = await nachrichtAnnehmen(admin, {
    kanal: "simulator",
    anbieterId: eingabe.data.anbieterId ? `sim-${ma.id}-${eingabe.data.anbieterId}` : `sim-${randomUUID()}`,
    von: ma.telefon,
    typ: eingabe.data.typ,
    text: eingabe.data.typ === "text" ? (eingabe.data.text ?? "") : null,
    beispielTranskript: eingabe.data.beispielTranskript,
  });
  if (ergebnis.status === "unbekannt") return Response.json({ fehler: "Nummer unbekannt" }, { status: 404 });

  if (ergebnis.status === "angenommen" && audio instanceof File && audio.size > 0) {
    if (audio.size > 16 * 1024 * 1024) return Response.json({ fehler: "Aufnahme zu groß" }, { status: 413 });
    const pfad = `${ma.betrieb_id}/sprache/${ergebnis.nachrichtId}.webm`;
    await admin.storage.from("medien").upload(pfad, audio, { contentType: audio.type || "audio/webm" });
    await admin.from("medien").insert({
      betrieb_id: ma.betrieb_id,
      nachricht_id: ergebnis.nachrichtId,
      art: "sprache",
      speicher_pfad: pfad,
      mime: audio.type || "audio/webm",
      groesse_bytes: audio.size,
    });
  }

  // Sofort bestätigen, im Hintergrund verarbeiten.
  after(() => auftraegeAbarbeiten(admin));
  return Response.json({ status: ergebnis.status }, { status: 202 });
}
