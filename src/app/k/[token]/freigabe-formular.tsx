"use client";
import { useActionState, useState } from "react";
import type { FormularZustand } from "./aktionen";

export function FreigabeFormular({
  aktion,
  nachtraeglich,
}: {
  aktion: (vorher: FormularZustand, form: FormData) => Promise<FormularZustand>;
  nachtraeglich: boolean;
}) {
  const [zustand, senden, laeuft] = useActionState(aktion, { fehler: null });
  const [ablehnen, setAblehnen] = useState(false);
  return (
    <form action={senden} className="space-y-4">
      <div>
        <label htmlFor="name" className="mb-1 block font-semibold">
          Ihr Name
        </label>
        <input id="name" name="name" autoComplete="name" required minLength={2} maxLength={100} className="eingabe w-full text-lg" />
      </div>
      {ablehnen && (
        <div>
          <label htmlFor="kommentar" className="mb-1 block font-semibold">
            Begründung <span className="font-normal text-tinte-2">(freiwillig)</span>
          </label>
          <textarea id="kommentar" name="kommentar" rows={3} maxLength={500} className="eingabe w-full" />
        </div>
      )}
      {zustand.fehler && (
        <p role="alert" className="border-l-4 border-fehler bg-fehler-hell p-3 text-sm">
          {zustand.fehler}
        </p>
      )}
      {ablehnen ? (
        <div className="grid gap-3">
          <button name="entscheidung" value="abgelehnt" disabled={laeuft} className="knopf min-h-14 w-full border-fehler text-lg text-fehler">
            {laeuft ? "Wird gespeichert …" : "Ablehnen bestätigen"}
          </button>
          <button type="button" onClick={() => setAblehnen(false)} className="min-h-11 text-tinte-2 underline underline-offset-4">
            Zurück
          </button>
        </div>
      ) : (
        <div className="grid gap-3">
          <button name="entscheidung" value="freigegeben" disabled={laeuft} className="knopf knopf-signal min-h-14 w-full text-lg">
            {laeuft ? "Wird gespeichert …" : nachtraeglich ? "Nachträglich freigeben" : "Freigeben"}
          </button>
          <button type="button" onClick={() => setAblehnen(true)} className="knopf min-h-14 w-full text-lg">
            Ablehnen
          </button>
        </div>
      )}
    </form>
  );
}
