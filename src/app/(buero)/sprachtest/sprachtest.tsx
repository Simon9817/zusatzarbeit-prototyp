"use client";
import { useState } from "react";
import type { SprachtestErgebnis } from "@/app/api/sprachtest/route";

type Zeile = { id: number; datei: File | null; original: string; ergebnis?: SprachtestErgebnis; fehler?: string; laeuft?: boolean };

const prozent = (x: number) => `${(x * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;

export function Sprachtest({ dienste }: { dienste: string[] }) {
  const [zeilen, setZeilen] = useState<Zeile[]>([{ id: 1, datei: null, original: "" }]);
  const [laeuft, setLaeuft] = useState(false);

  const aendern = (id: number, teil: Partial<Zeile>) => setZeilen((z) => z.map((x) => (x.id === id ? { ...x, ...teil } : x)));

  async function alleTesten() {
    setLaeuft(true);
    for (const z of zeilen) {
      if (!z.datei) continue;
      aendern(z.id, { laeuft: true, fehler: undefined, ergebnis: undefined });
      const f = new FormData();
      f.set("audio", z.datei);
      f.set("original", z.original);
      try {
        const res = await fetch("/api/sprachtest", { method: "POST", body: f });
        const daten = await res.json().catch(() => null);
        if (!res.ok || !daten) aendern(z.id, { laeuft: false, fehler: daten?.fehler ?? "Hat nicht geklappt." });
        else aendern(z.id, { laeuft: false, ergebnis: daten as SprachtestErgebnis });
      } catch {
        aendern(z.id, { laeuft: false, fehler: "Keine Verbindung." });
      }
    }
    setLaeuft(false);
  }

  // Zusammenfassung je Dienst über alle Aufnahmen mit Original
  const summe = new Map<string, { wer: number[]; gefunden: number; gesamt: number; ms: number[] }>();
  for (const z of zeilen)
    for (const d of z.ergebnis?.dienste ?? []) {
      const s = summe.get(d.name) ?? { wer: [], gefunden: 0, gesamt: 0, ms: [] };
      if (d.wer !== null) s.wer.push(d.wer);
      if (d.wichtig) {
        s.gefunden += d.wichtig.gefunden;
        s.gesamt += d.wichtig.gesamt;
      }
      s.ms.push(d.dauerMs);
      summe.set(d.name, s);
    }

  return (
    <div className="mt-6">
      <p className="text-sm text-tinte-2">Angeschlossen: {dienste.join(", ")}</p>
      <ol className="mt-3 space-y-3">
        {zeilen.map((z, i) => (
          <li key={z.id} className="blatt p-4">
            <p className="feldname">Aufnahme {i + 1}</p>
            <div className="mt-2 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <label className="block">
                <span className="text-sm font-medium">Sprachnachricht (bis 4 MB)</span>
                <input type="file" accept="audio/*,.ogg,.opus,.m4a,.mp3,.wav" className="mt-1 block w-full text-sm" onChange={(e) => aendern(z.id, { datei: e.target.files?.[0] ?? null })} />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Was wirklich gesagt wurde</span>
                <textarea className="eingabe mt-1 min-h-20 w-full" value={z.original} onChange={(e) => aendern(z.id, { original: e.target.value })} placeholder="Wörtlich abschreiben, auch Zahlen und Materialien" />
              </label>
            </div>
            {z.laeuft && <p className="mt-2 text-sm text-tinte-2" role="status">Wird ausgewertet …</p>}
            {z.fehler && <p className="mt-2 text-sm text-fehler" role="alert">{z.fehler}</p>}
            {z.ergebnis && (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {z.ergebnis.dienste.map((d) => (
                  <div key={d.name} className="border border-linie bg-white p-3">
                    <p className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                      {d.name}
                      <span className="zahl text-sm font-normal text-tinte-2">
                        {d.wer !== null ? `${prozent(d.wer)} Wortfehler · ` : ""}
                        {(d.dauerMs / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} s
                      </span>
                    </p>
                    {d.text ? <p className="mt-1 text-sm">„{d.text}“</p> : <p className="mt-1 text-sm text-fehler">{d.fehler}</p>}
                    {d.wichtig && d.wichtig.gesamt > 0 && (
                      <p className={`mt-1 text-sm ${d.wichtig.fehlend.length ? "text-warnung" : "text-ok"}`}>
                        Zahlen und Fachwörter: {d.wichtig.gefunden} von {d.wichtig.gesamt}
                        {d.wichtig.fehlend.length ? ` (fehlt: ${d.wichtig.fehlend.join(", ")})` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-3">
        {zeilen.length < 10 && (
          <button type="button" className="knopf min-h-11 px-4" onClick={() => setZeilen((z) => [...z, { id: Math.max(...z.map((x) => x.id)) + 1, datei: null, original: "" }])}>
            Weitere Aufnahme
          </button>
        )}
        <button type="button" className="knopf knopf-haupt min-h-11 px-5" disabled={laeuft || !zeilen.some((z) => z.datei)} onClick={alleTesten}>
          {laeuft ? "Läuft …" : "Alle auswerten"}
        </button>
      </div>
      {summe.size > 0 && (
        <section className="blatt mt-6 p-4" aria-label="Zusammenfassung">
          <h2 className="text-xl font-bold">Zusammenfassung</h2>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-tinte-2">
                <th className="py-1 font-medium">Dienst</th>
                <th className="py-1 font-medium">Wortfehler (Mittel)</th>
                <th className="py-1 font-medium">Zahlen und Fachwörter</th>
                <th className="py-1 font-medium">Dauer (Mittel)</th>
              </tr>
            </thead>
            <tbody>
              {[...summe].map(([name, s]) => (
                <tr key={name} className="border-t border-linie">
                  <td className="py-1.5 font-semibold">{name}</td>
                  <td className="zahl py-1.5">{s.wer.length ? prozent(s.wer.reduce((a, b) => a + b, 0) / s.wer.length) : "–"}</td>
                  <td className="zahl py-1.5">{s.gesamt ? `${s.gefunden} von ${s.gesamt}` : "–"}</td>
                  <td className="zahl py-1.5">{(s.ms.reduce((a, b) => a + b, 0) / s.ms.length / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
