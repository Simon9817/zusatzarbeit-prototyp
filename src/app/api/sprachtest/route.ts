import { bueroZugang } from "@/lib/export/zugang";
import { sprachDienste } from "@/lib/providers";
import { fachwoerterLaden } from "@/lib/verarbeitung/dialog";
import { wichtigeWoerter, wortfehlerrate } from "@/lib/sprachtest/wer";

export const maxDuration = 120;

const MAX_BYTES = 4 * 1024 * 1024;

export type SprachtestErgebnis = {
  dienste: { name: string; modell: string; text: string | null; fehler: string | null; wer: number | null; wichtig: { gesamt: number; gefunden: number; fehlend: string[] } | null; dauerMs: number }[];
};

/**
 * Eine Sprachnachricht durch alle angeschlossenen Dienste schicken und mit dem
 * Original vergleichen. Die Aufnahme wird nicht gespeichert, nur an die Dienste geschickt.
 */
export async function POST(request: Request) {
  const z = await bueroZugang();
  if (!z) return Response.json({ fehler: "Nicht angemeldet" }, { status: 401 });
  const { data: nutzer } = await z.db.from("nutzer").select("rolle").eq("id", z.nutzerId).single();
  if (nutzer?.rolle !== "chef") return Response.json({ fehler: "Nur für die Geschäftsführung" }, { status: 403 });
  const dienste = sprachDienste();
  if (!dienste.length) return Response.json({ fehler: "Kein Sprachdienst angeschlossen." }, { status: 400 });

  const form = await request.formData().catch(() => null);
  const datei = form?.get("audio");
  const original = String(form?.get("original") ?? "").trim();
  if (!(datei instanceof File) || datei.size === 0) return Response.json({ fehler: "Keine Aufnahme." }, { status: 400 });
  if (datei.size > MAX_BYTES) return Response.json({ fehler: "Aufnahme zu groß (höchstens 4 MB)." }, { status: 413 });

  const fachwoerter = await fachwoerterLaden(z.db, z.betriebId);
  const daten = new Uint8Array(await datei.arrayBuffer());
  const ergebnis: SprachtestErgebnis = {
    dienste: await Promise.all(
      dienste.map(async (d) => {
        const start = Date.now();
        const t = await d.dienst.transkribieren({ daten, mime: datei.type || "audio/ogg", dateiname: datei.name || "aufnahme", fachwoerter });
        const dauerMs = Date.now() - start;
        if (!t.ok) return { name: d.name, modell: d.modell, text: null, fehler: t.grund === "unverstaendlich" ? "Nichts verstanden" : "Dienst hat nicht geantwortet", wer: null, wichtig: null, dauerMs };
        return {
          name: d.name,
          modell: d.modell,
          text: t.text,
          fehler: null,
          wer: original ? wortfehlerrate(original, t.text) : null,
          wichtig: original ? wichtigeWoerter(original, t.text, fachwoerter) : null,
          dauerMs,
        };
      }),
    ),
  };
  return Response.json(ergebnis, { headers: { "Cache-Control": "no-store" } });
}
