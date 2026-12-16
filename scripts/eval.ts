/**
 * npm run eval – schickt die 30 Testnachrichten durch die Auswertung und zählt
 * Fehler und erfundene Werte. Ohne ANTHROPIC_API_KEY läuft der Beispielmodus.
 * Ergebnis zusätzlich als JSON unter eval-ergebnisse/.
 */
import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";

config({ path: ".env.local" });

async function main() {
  const { aiProvider } = await import("../src/lib/providers");
  const { evalLaufen, alsText } = await import("../src/lib/eval/lauf");
  const r = await evalLaufen(aiProvider());
  console.log(alsText(r));
  mkdirSync("eval-ergebnisse", { recursive: true });
  const datei = `eval-ergebnisse/${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}-${r.beispiel ? "beispiel" : r.modell}.json`;
  writeFileSync(datei, JSON.stringify(r, null, 2));
  console.log(`\nGespeichert: ${datei}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
