"use client";
import { useActionState } from "react";
import { anmelden, type AnmeldeZustand } from "./actions";

export function AnmeldeFormular() {
  const [zustand, aktion, laeuft] = useActionState<AnmeldeZustand, FormData>(anmelden, { fehler: null });
  return (
    <form action={aktion} className="space-y-4">
      <label className="block">
        <span className="feldname">E-Mail</span>
        <input name="email" type="email" autoComplete="email" required className="eingabe mt-1" />
      </label>
      <label className="block">
        <span className="feldname">Passwort</span>
        <input name="passwort" type="password" autoComplete="current-password" required className="eingabe mt-1" />
      </label>
      {zustand.fehler && (
        <p role="alert" className="border-l-4 border-fehler bg-fehler-hell p-3 text-sm text-fehler">
          {zustand.fehler}
        </p>
      )}
      <button type="submit" className="knopf knopf-haupt w-full" disabled={laeuft}>
        {laeuft ? "Wird geprüft …" : "Anmelden"}
      </button>
    </form>
  );
}
