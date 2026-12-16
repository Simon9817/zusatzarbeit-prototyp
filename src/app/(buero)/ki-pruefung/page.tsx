import type { Metadata } from "next";
import { beispielModus } from "@/lib/env";
import { TESTSATZ } from "@/lib/eval/testsatz";
import { Pruefung } from "./pruefung";

export const metadata: Metadata = { title: "KI-Prüfung" };

export default function KiPruefung() {
  const beispiel = beispielModus().ki;
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <p className="feldname">Einstellungen</p>
      <h1 className="text-3xl font-bold">KI-Prüfung mit {TESTSATZ.length} Testnachrichten</h1>
      <p className="mt-2 max-w-3xl text-tinte-2">
        Erfundene Nachrichten von Monteuren laufen durch die Auswertung. Gezählt wird, was richtig gelesen wurde, was falsch ist und vor allem jeder
        Wert, der <strong>nicht in der Nachricht steht</strong> (erfundene Uhrzeit, Menge, Material, Person oder Baustelle).
      </p>
      <p className={`mt-3 max-w-3xl text-sm ${beispiel ? "text-warnung" : "text-tinte-2"}`}>
        {beispiel
          ? "Beispielmodus: Es ist keine echte KI angeschlossen. Geprüft wird die einfache Mustererkennung. Kostet nichts."
          : "Echte KI angeschlossen. Ein Durchlauf dauert etwa eine Minute und kostet grob 30 bis 60 Cent beim KI-Anbieter."}
      </p>
      <Pruefung />
    </main>
  );
}
