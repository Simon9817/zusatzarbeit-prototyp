"use client";
import { useState } from "react";
import type { EvalErgebnis } from "@/lib/eval/lauf";

export function Pruefung() {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [r, setR] = useState<EvalErgebnis | null>(null);

  async function starten() {
    setLaeuft(true);
    setFehler(null);
    try {
      const res = await fetch("/api/eval", { method: "POST" });
      const daten = await res.json().catch(() => null);
      if (!res.ok || !daten) setFehler(daten?.fehler ?? "Der Testsatz konnte nicht laufen. Bitte später noch einmal versuchen.");
      else setR(daten as EvalErgebnis);
    } catch {
      setFehler("Keine Verbindung. Bitte noch einmal versuchen.");
    } finally {
      setLaeuft(false);
    }
  }

  const z = r?.zusammenfassung;
  return (
    <div className="mt-6">
      <button type="button" className="knopf knopf-haupt min-h-11 px-5" onClick={starten} disabled={laeuft}>
        {laeuft ? "Läuft … (bis zu einer Minute)" : r ? "Nochmal laufen lassen" : "Testsatz starten"}
      </button>
      {fehler && (
        <p role="alert" className="mt-3 text-fehler">
          {fehler}
        </p>
      )}
      {r && z && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <Kachel titel="Erfundene Werte" wert={String(z.erfunden)} text={`in ${z.faelleMitErfundenem} von ${z.faelle} Nachrichten`} warnung={z.erfunden > 0} />
            <Kachel titel="Richtig gelesen" wert={`${z.quote.toLocaleString("de-DE")} %`} text={`${z.richtig} von ${z.pruefpunkte} Prüfpunkten`} />
            <Kachel titel="Auswertung" wert={r.beispiel ? "Beispiel" : "KI"} text={`${r.beispiel ? "Mustererkennung" : r.modell} · ${r.dauerSekunden} s${z.abgebrochen ? ` · ${z.abgebrochen} Abbrüche` : ""}`} />
          </div>
          <ol className="blatt mt-6 divide-y divide-linie">
            {r.faelle.map((f) => (
              <li key={f.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">
                    <span className="zahl mr-2 text-tinte-3">{f.id}</span>
                    {f.thema}
                  </p>
                  <span
                    className={`stempel ${f.erfunden.length ? "border-fehler text-fehler" : f.fehler.length ? "border-warnung text-warnung" : "border-ok text-ok"}`}
                  >
                    {f.erfunden.length ? "Erfunden" : f.fehler.length ? `${f.richtig}/${f.pruefpunkte}` : "Richtig"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-tinte-2">„{f.nachricht}“</p>
                {(f.erfunden.length > 0 || f.fehler.length > 0) && (
                  <ul className="mt-2 space-y-0.5 text-sm">
                    {f.erfunden.map((x) => (
                      <li key={x} className="text-fehler">
                        Erfunden: {x}
                      </li>
                    ))}
                    {f.fehler.map((x) => (
                      <li key={x} className="text-warnung">
                        {x}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function Kachel({ titel, wert, text, warnung }: { titel: string; wert: string; text: string; warnung?: boolean }) {
  return (
    <div className={`blatt p-4 ${warnung ? "blatt-signal" : ""}`}>
      <p className="feldname">{titel}</p>
      <p className={`zahl mt-1 text-3xl ${warnung ? "text-fehler" : ""}`}>{wert}</p>
      <p className="mt-1 text-sm text-tinte-2">{text}</p>
    </div>
  );
}
