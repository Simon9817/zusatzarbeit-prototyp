import { adminDb } from "@/lib/db/admin";
import { linkAufloesen } from "@/lib/verarbeitung/kundenlink";
import { freigabePdfDatenLaden, pdfDatenLaden } from "@/lib/pdf/daten";
import { freigabePdf } from "@/lib/pdf/freigabe";
import { regieberichtPdf } from "@/lib/pdf/regiebericht";
import { datumDeutsch } from "@/lib/domain/zeit";

const KOPF = { "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

/**
 * Kopie für den Kunden: der unterschriebene Bericht (Unterschrift-Link) oder die
 * Freigabe mit seiner Entscheidung (Freigabe-Link, erst nach der Entscheidung).
 */
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const db = adminDb();
  const l = await linkAufloesen(db, token);
  if (l.zustand === "gueltig" && l.link.zweck === "freigabe" && l.link.zusatzarbeit_id) {
    const d = await freigabePdfDatenLaden(db, l.link.betrieb_id, l.link.zusatzarbeit_id);
    if (!d || d.entscheidungen.length === 0) return new Response("Noch keine Entscheidung", { status: 404 });
    const pdf = await freigabePdf(d);
    return new Response(new Uint8Array(pdf), { headers: { ...KOPF, "Content-Disposition": `attachment; filename="Freigabe_Zusatzarbeit.pdf"` } });
  }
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
