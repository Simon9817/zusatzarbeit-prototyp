import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { adminDb } from "@/lib/db/admin";
import { auftraegeAbarbeiten } from "@/lib/verarbeitung/worker";

/**
 * Arbeitet hängende oder liegengebliebene Aufträge ab. Wird regelmäßig
 * aufgerufen (Zeitplan) und ist mit einem Schlüssel geschützt.
 */
export async function POST(request: Request) {
  const erwartet = Buffer.from(env().VERARBEITUNG_SCHLUESSEL);
  const gegeben = Buffer.from(request.headers.get("x-verarbeitung-schluessel") ?? "");
  if (gegeben.length !== erwartet.length || !timingSafeEqual(gegeben, erwartet)) {
    return Response.json({ fehler: "Nicht erlaubt" }, { status: 401 });
  }
  const anzahl = await auftraegeAbarbeiten(adminDb());
  return Response.json({ verarbeitet: anzahl });
}
