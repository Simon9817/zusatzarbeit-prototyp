"use client";
import { useActionState, useState } from "react";

type Ergebnis = { fehler: string | null; url?: string };

/** Erzeugt einen neuen Kundenlink. Der Link wird nur jetzt angezeigt (gespeichert ist nur sein Hash). */
export function LinkKnopf({ aktion, text }: { aktion: (v: Ergebnis) => Promise<Ergebnis>; text: string }) {
  const [zustand, ausfuehren, laeuft] = useActionState(aktion, { fehler: null });
  const [kopiert, setKopiert] = useState(false);
  return (
    <div>
      <form action={ausfuehren}>
        <button className="knopf w-full sm:w-auto" disabled={laeuft}>
          {laeuft ? "Wird erstellt …" : text}
        </button>
      </form>
      {zustand.fehler && (
        <p role="alert" className="mt-2 text-sm text-fehler">
          {zustand.fehler}
        </p>
      )}
      {zustand.url && (
        <div className="mt-3 border-l-4 border-ok bg-ok-hell p-3 text-sm">
          <p className="font-semibold">Link erstellt und an den Monteur geschickt.</p>
          <p className="mt-1 break-all font-mono text-xs">{zustand.url}</p>
          <button
            type="button"
            className="mt-2 min-h-10 underline underline-offset-4"
            onClick={async () => {
              await navigator.clipboard.writeText(zustand.url!);
              setKopiert(true);
            }}
          >
            {kopiert ? "Kopiert" : "Link kopieren"}
          </button>
        </div>
      )}
    </div>
  );
}
