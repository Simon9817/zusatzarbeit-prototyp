import { z } from "zod";
import { abrechnungLaden } from "@/lib/export/daten";
import { abrechnungCsv } from "@/lib/export/csv";
import { bueroZugang, dateiAntwort } from "@/lib/export/zugang";
import { rechnungsentwurfPdf } from "@/lib/pdf/rechnungsentwurf";
import { heuteIso, datumDeutsch } from "@/lib/domain/zeit";

const Ids = z.array(z.string().uuid()).min(1).max(500);

/** Abrechnungs-Export für ausgewählte Berichte: allgemeine CSV oder Rechnungsentwurf (PDF). */
export async function GET(request: Request) {
  const z_ = await bueroZugang();
  if (!z_) return new Response("Nicht angemeldet", { status: 401 });
  const url = new URL(request.url);
  const ids = Ids.safeParse(url.searchParams.getAll("bericht"));
  if (!ids.success) return new Response("Bitte mindestens einen Bericht auswählen.", { status: 400 });
  const format = url.searchParams.get("format") === "rechnung" ? "rechnung" : "csv";
  const gruppen = await abrechnungLaden(z_.db, z_.betriebId, ids.data);
  if (!gruppen.length) return new Response("Für die Auswahl gibt es keine bestätigten Berichte.", { status: 409 });
  const tag = heuteIso();
  await z_.db.from("exporte").insert({
    betrieb_id: z_.betriebId,
    art: format === "csv" ? "csv" : "rechnungsentwurf",
    bericht_ids: [...new Set(gruppen.flatMap((g) => g.posten.map((p) => p.berichtId)))],
    erstellt_von: z_.nutzerId,
  });
  if (format === "csv") {
    return dateiAntwort(abrechnungCsv(gruppen.flatMap((g) => g.posten)), "text/csv; charset=utf-8", `Abrechnung_${tag}.csv`);
  }
  const { data: b } = await z_.db.from("betriebe").select("name, anschrift, telefon, email, logo_pfad").eq("id", z_.betriebId).single();
  let logo: Buffer | null = null;
  if (b?.logo_pfad) {
    const { data } = await z_.db.storage.from("medien").download(b.logo_pfad);
    logo = data ? Buffer.from(await data.arrayBuffer()) : null;
  }
  const pdf = await rechnungsentwurfPdf(
    { betrieb: b?.name ?? "", anschrift: b?.anschrift ?? null, kontakt: [b?.telefon, b?.email].filter(Boolean).join(" · ") || null, logo, erstellt: datumDeutsch(tag) },
    gruppen,
  );
  return dateiAntwort(new Uint8Array(pdf), "application/pdf", `Rechnungsentwurf_${tag}.pdf`);
}
