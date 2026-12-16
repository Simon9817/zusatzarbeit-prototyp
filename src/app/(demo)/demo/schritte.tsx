"use client";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Szenario } from "@/lib/demo/szenarien";
import { fotoFormular, simulatorSenden, textFormular } from "@/components/chat/senden";

const EREIGNIS = "regiebuch-demo-fortschritt";

function abonnieren(neu: () => void) {
  window.addEventListener("storage", neu);
  window.addEventListener(EREIGNIS, neu);
  return () => {
    window.removeEventListener("storage", neu);
    window.removeEventListener(EREIGNIS, neu);
  };
}

/** Geführte Schritte eines Szenarios. Der Fortschritt bleibt im Browser gespeichert. */
export function Schritte({ szenario, mitarbeiterId, zurueckgesetzt }: { szenario: Szenario; mitarbeiterId: string; zurueckgesetzt: string | null }) {
  const schluessel = `regiebuch-demo-${szenario.id}`;
  const roh = useSyncExternalStore(
    abonnieren,
    () => localStorage.getItem(schluessel) ?? "[]",
    () => "[]",
  );
  const erledigt = lesen(roh);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const router = useRouter();

  // Nach „Demo zurücksetzen“ einmalig allen Fortschritt löschen (je Zurücksetzen nur einmal).
  useEffect(() => {
    if (!zurueckgesetzt || localStorage.getItem("regiebuch-demo-zuletzt") === zurueckgesetzt) return;
    for (const k of Object.keys(localStorage)) if (k.startsWith("regiebuch-demo-")) localStorage.removeItem(k);
    localStorage.setItem("regiebuch-demo-zuletzt", zurueckgesetzt);
    window.dispatchEvent(new Event(EREIGNIS));
  }, [zurueckgesetzt]);

  function abhaken(i: number) {
    localStorage.setItem(schluessel, JSON.stringify([...new Set([...erledigt, i])]));
    window.dispatchEvent(new Event(EREIGNIS));
  }

  function ausfuehren(i: number) {
    const s = szenario.schritte[i];
    setFehler(null);
    starte(async () => {
      let form: FormData | null = null;
      if (s.art === "nachricht") form = textFormular(mitarbeiterId, s.text, s.sprache);
      if (s.art === "foto") form = await fotoFormular(mitarbeiterId, s.pfad);
      if (!form) {
        setFehler("Beispielfoto nicht gefunden.");
        return;
      }
      const f = await simulatorSenden(form);
      if (f) {
        setFehler(f);
        return;
      }
      abhaken(i);
      router.refresh();
    });
  }

  const naechster = szenario.schritte.findIndex((_, i) => !erledigt.includes(i));

  return (
    <div>
      <ol className="space-y-2">
        {szenario.schritte.map((s, i) => {
          const fertig = erledigt.includes(i);
          const aktiv = i === naechster;
          return (
            <li
              key={i}
              className={`flex gap-3 rounded-[3px] border p-2.5 text-sm ${aktiv ? "border-tinte bg-white" : "border-linie bg-blatt"} ${fertig ? "opacity-60" : ""}`}
            >
              <span
                aria-hidden
                className={`zahl flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${fertig ? "bg-ok text-white" : aktiv ? "bg-tinte text-blatt" : "border border-linie-stark"}`}
              >
                {fertig ? "✓" : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                {s.art === "hinweis" ? (
                  <>
                    <p>{s.text}</p>
                    <div className="mt-1.5 flex flex-wrap gap-x-4">
                      {s.ansicht && (
                        <a href={s.ansicht} target="rechts" className="inline-flex min-h-9 items-center" onClick={() => abhaken(i)}>
                          Rechts zeigen
                        </a>
                      )}
                      {!fertig && (
                        <button type="button" className="min-h-9 text-tinte-2 underline underline-offset-4" onClick={() => abhaken(i)}>
                          Erledigt
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-tinte-2">{s.art === "foto" ? "Foto schicken" : "Nachricht schicken"}</p>
                    <p className="mt-0.5 font-medium">{s.art === "foto" ? s.anzeige : (s.anzeige ?? `„${s.text}“`)}</p>
                    <button type="button" disabled={laeuft} onClick={() => ausfuehren(i)} className={`knopf mt-2 min-h-10 px-4 text-sm ${aktiv ? "knopf-haupt" : ""}`}>
                      {laeuft && aktiv ? "Wird gesendet …" : fertig ? "Nochmal senden" : "Senden"}
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {fehler && (
        <p role="alert" className="mt-2 text-sm text-fehler">
          {fehler}
        </p>
      )}
    </div>
  );
}

function lesen(roh: string): number[] {
  try {
    const x = JSON.parse(roh);
    return Array.isArray(x) ? x.filter((n): n is number => typeof n === "number") : [];
  } catch {
    return [];
  }
}
