"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import type { FormularZustand } from "./aktionen";

/** Unterschriftenfeld für Finger oder Maus. Ergebnis als PNG. */
export function UnterschriftFormular({ aktion }: { aktion: (vorher: FormularZustand, form: FormData) => Promise<FormularZustand> }) {
  const [zustand, senden, laeuft] = useActionState(aktion, { fehler: null });
  const leinwand = useRef<HTMLCanvasElement>(null);
  const [bild, setBild] = useState("");
  const zeichnet = useRef(false);
  const striche = useRef(0);

  useEffect(() => {
    const c = leinwand.current;
    if (!c) return;
    const skalieren = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const ctx = c.getContext("2d")!;
      ctx.scale(dpr, dpr);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1b232d";
      striche.current = 0;
      setBild("");
    };
    skalieren();
    window.addEventListener("resize", skalieren);
    return () => window.removeEventListener("resize", skalieren);
  }, []);

  function punkt(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function leeren() {
    const c = leinwand.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    striche.current = 0;
    setBild("");
  }

  return (
    <form action={senden} className="space-y-4">
      <div>
        <label htmlFor="name" className="mb-1 block font-semibold">
          Ihr Name
        </label>
        <input id="name" name="name" autoComplete="name" required minLength={2} maxLength={100} className="eingabe w-full text-lg" />
      </div>
      <div>
        <div className="mb-1 flex items-end justify-between">
          <span id="feld-titel" className="font-semibold">
            Unterschrift
          </span>
          <button type="button" onClick={leeren} className="min-h-11 px-2 text-sm text-tinte-2 underline underline-offset-4">
            Löschen
          </button>
        </div>
        <canvas
          ref={leinwand}
          role="img"
          aria-labelledby="feld-titel"
          data-testid="unterschriftenfeld"
          className="h-44 w-full touch-none rounded-[2px] border-2 border-dashed border-linie-stark bg-white"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            zeichnet.current = true;
            const ctx = e.currentTarget.getContext("2d")!;
            const p = punkt(e);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
          }}
          onPointerMove={(e) => {
            if (!zeichnet.current) return;
            const ctx = e.currentTarget.getContext("2d")!;
            const p = punkt(e);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }}
          onPointerUp={(e) => {
            if (!zeichnet.current) return;
            zeichnet.current = false;
            striche.current += 1;
            setBild(e.currentTarget.toDataURL("image/png"));
          }}
        />
        <p className="mt-1 text-sm text-tinte-2">Mit dem Finger im Feld unterschreiben.</p>
      </div>
      <input type="hidden" name="bild" value={bild} />
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" name="bestaetigt" value="ja" required className="mt-1 size-5 accent-tinte" />
        <span>Ich habe den Bericht gelesen. Arbeit, Zeiten und Material sind richtig.</span>
      </label>
      {zustand.fehler && (
        <p role="alert" className="border-l-4 border-fehler bg-fehler-hell p-3 text-sm">
          {zustand.fehler}
        </p>
      )}
      <button disabled={laeuft || !bild} className="knopf knopf-signal min-h-14 w-full text-lg">
        {laeuft ? "Wird gespeichert …" : "Unterschreiben"}
      </button>
    </form>
  );
}
