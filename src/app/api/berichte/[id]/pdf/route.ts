import { z } from "zod";
import { nutzerDb } from "@/lib/db/server";
import { regieberichtPdf } from "@/lib/pdf/regiebericht";
import { datumDeutsch } from "@/lib/domain/zeit";
import { pdfDatenLaden } from "@/lib/pdf/daten";

/** PDF der aktuellen, unveränderlichen Berichtsversion. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return new Response("Nicht gefunden", { status: 404 });
  const db = await nutzerDb();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return new Response("Nicht angemeldet", { status: 401 });

  // RLS sorgt dafür, dass nur Berichte des eigenen Betriebs gefunden werden.
  const { data: b } = await db.from("berichte").select("betrieb_id").eq("id", id).maybeSingle();
  const daten = b ? await pdfDatenLaden(db, b.betrieb_id, id) : null;
  if (!b || !daten) return new Response("Für diesen Bericht gibt es noch keine bestätigte Version.", { status: 409 });
  const inhalt = daten.inhalt;
  const pdf = await regieberichtPdf(daten);
  const v = { betrieb_id: b.betrieb_id as string };
  await db.from("exporte").insert({ betrieb_id: v.betrieb_id, art: "pdf", bericht_ids: [id], erstellt_von: auth.user.id });
  const name = `${inhalt.art === "tages" ? "Tagesbericht" : "Regiebericht"}_${inhalt.kunde.replace(/[^A-Za-z0-9äöüÄÖÜß]+/g, "_")}_${datumDeutsch(inhalt.datum)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
