import "server-only";
import { nutzerDb } from "@/lib/db/server";

/** Angemeldete Büro-Person für Download-Routen (ohne Umleitung). */
export async function bueroZugang() {
  const db = await nutzerDb();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return null;
  const { data } = await db.from("nutzer").select("id, betrieb_id").eq("id", auth.user.id).maybeSingle();
  if (!data) return null;
  return { db, nutzerId: data.id as string, betriebId: data.betrieb_id as string };
}

export function dateiAntwort(inhalt: string | Uint8Array, typ: string, dateiname: string) {
  const ascii = dateiname.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/"/g, "");
  return new Response(inhalt as BodyInit, {
    headers: {
      "Content-Type": typ,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(dateiname)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
