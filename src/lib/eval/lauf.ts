import type { AiProvider } from "@/lib/providers/ai/types";
import { TESTSATZ, eingabeFuer, type Testfall } from "./testsatz";
import { bewerten, zusammenfassen, type FallErgebnis } from "./bewerten";

export type EvalErgebnis = {
  modell: string;
  beispiel: boolean;
  dauerSekunden: number;
  zusammenfassung: ReturnType<typeof zusammenfassen>;
  faelle: (FallErgebnis & { nachricht: string; abbruch?: string })[];
};

/** Lässt alle Testfälle durch die Auswertung laufen, höchstens `parallel` gleichzeitig. */
export async function evalLaufen(ai: AiProvider, parallel = 4, faelle: Testfall[] = TESTSATZ): Promise<EvalErgebnis> {
  const start = Date.now();
  const ergebnisse: EvalErgebnis["faelle"] = new Array(faelle.length);
  let modell = "";
  let beispiel = false;
  let naechster = 0;
  async function arbeiter() {
    while (naechster < faelle.length) {
      const i = naechster++;
      const fall = faelle[i];
      try {
        const r = await ai.auswerten(eingabeFuer(fall));
        modell = r.modell;
        beispiel = r.beispiel;
        ergebnisse[i] = { ...bewerten(fall, r.auswertung), nachricht: fall.nachricht };
      } catch (e) {
        // Nur die Fehlerart festhalten, keine Inhalte.
        const art = e instanceof Error ? e.name : "Fehler";
        ergebnisse[i] = { id: fall.id, thema: fall.thema, nachricht: fall.nachricht, pruefpunkte: 1, richtig: 0, fehler: [`Abbruch: ${art}`], erfunden: [], abbruch: art };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, faelle.length) }, arbeiter));
  return { modell, beispiel, dauerSekunden: Math.round((Date.now() - start) / 100) / 10, zusammenfassung: zusammenfassen(ergebnisse), faelle: ergebnisse };
}

export function alsText(r: EvalErgebnis): string {
  const z = r.zusammenfassung;
  const zeilen = [
    `Testsatz: ${z.faelle} Nachrichten · Auswertung: ${r.beispiel ? "BEISPIELMODUS (keine echte KI)" : r.modell} · ${r.dauerSekunden} s`,
    `Richtig: ${z.richtig} von ${z.pruefpunkte} Prüfpunkten (${z.quote.toLocaleString("de-DE")} %)`,
    `ERFUNDENE WERTE: ${z.erfunden} (in ${z.faelleMitErfundenem} Nachrichten)${z.abgebrochen ? ` · Abbrüche: ${z.abgebrochen}` : ""}`,
    "",
  ];
  for (const f of r.faelle) {
    const zeichen = f.erfunden.length ? "!!" : f.fehler.length ? "--" : "ok";
    zeilen.push(`${zeichen} ${f.id} ${f.thema}: ${f.richtig}/${f.pruefpunkte}`);
    for (const x of f.erfunden) zeilen.push(`     ERFUNDEN ${x}`);
    for (const x of f.fehler) zeilen.push(`     Fehler   ${x}`);
  }
  return zeilen.join("\n");
}
