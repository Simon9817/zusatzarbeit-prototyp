import { adminDb } from "@/lib/db/admin";
import { linkAufloesen } from "@/lib/verarbeitung/kundenlink";
import { pdfDatenLaden } from "@/lib/pdf/daten";
import { regieberichtPdf } from "@/lib/pdf/regiebericht";
import { datumDeutsch } from "@/lib/domain/zeit";

/** Kopie des unterschriebenen Berichts für den Kunden. Nur über einen gültigen Unterschrift-Link. */
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const db = adminDb();
  const l = await linkAufloesen(db, token);
  if (l.zustand !== "gueltig" || l.link.zweck !== "unterschrift" || !l.link.bericht_id || !l.link.bericht_version)
    return new Response("Link nicht gültig", { status: 404 });
  const daten = await pdfDatenLaden(db, l.link.betrieb_id, l.link.bericht_id, l.link.bericht_version);
  if (!daten) return new Response("Nicht gefunden", { status: 404 });
  const pdf = await regieberichtPdf(daten);
  const name = `Regiebericht_${datumDeutsch(daten.inhalt.datum)}_Version_${daten.version}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
