import { createHash } from "node:crypto";
import { adminDb } from "@/lib/db/admin";
import { auftraegeAbarbeiten } from "@/lib/verarbeitung/worker";
import { fristenPruefen } from "@/lib/verarbeitung/fristen";

export const maxDuration = 60;

/**
 * Wird jede Minute von der Datenbank (pg_cron + pg_net) aufgerufen.
 * Der Einmal-Code wird gegen die Datenbank geprüft und dabei verbraucht,
 * die Datenbank braucht also keinen geheimen Schlüssel der App.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code : "";
  if (!/^[0-9a-f]{48}$/.test(code)) return Response.json({ fehler: "Nicht erlaubt" }, { status: 401 });
  const db = adminDb();
  const { data: gueltig } = await db.rpc("weckruf_einloesen", { p_code_hash: createHash("sha256").update(code).digest("hex") });
  if (gueltig !== true) return Response.json({ fehler: "Nicht erlaubt" }, { status: 401 });
  const verarbeitet = await auftraegeAbarbeiten(db);
  const keineAntwort = await fristenPruefen(db);
  return Response.json({ verarbeitet, keineAntwort });
}
