import { bueroZugang, dateiAntwort } from "@/lib/export/zugang";
import { freigabePdfDatenLaden } from "@/lib/pdf/daten";
import { freigabePdf } from "@/lib/pdf/freigabe";

/** Freigabe-PDF einer Zusatzarbeit für das Büro. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const z = await bueroZugang();
  if (!z) return new Response("Nicht angemeldet", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Nicht gefunden", { status: 404 });
  const d = await freigabePdfDatenLaden(z.db, z.betriebId, id);
  if (!d) return new Response("Nicht gefunden", { status: 404 });
  const kunde = d.ansicht.kunde.replace(/[^\p{L}\p{N}]+/gu, "_");
  return dateiAntwort(new Uint8Array(await freigabePdf(d)), "application/pdf", `Freigabe_${kunde}.pdf`);
}
