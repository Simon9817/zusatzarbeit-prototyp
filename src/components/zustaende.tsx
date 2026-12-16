"use client";
import Link from "next/link";

/** Fehleranzeige für Fehlergrenzen. Zeigt nie den Fehlertext selbst, nur eine Kennung. */
export function FehlerAnzeige({ error, retry, zurueck }: { error: unknown; retry: () => void; zurueck?: { href: string; text: string } }) {
  const kennung = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <div className="blatt blatt-signal p-6" role="alert">
        <p className="feldname text-fehler">Fehler</p>
        <h1 className="mt-1 text-xl font-bold">Das hat gerade nicht geklappt.</h1>
        <p className="mt-2 text-tinte-2">
          Die Seite konnte nicht geladen werden. Es ist nichts verloren gegangen. Bitte noch einmal versuchen. Wenn es wieder passiert, hilft meist ein Neuladen in ein paar Minuten.
        </p>
        {kennung && <p className="zahl mt-3 text-xs text-tinte-3">Kennung für Rückfragen: {kennung}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="knopf knopf-haupt min-h-11 px-4" onClick={() => retry()}>
            Nochmal versuchen
          </button>
          {zurueck && (
            <Link href={zurueck.href} className="knopf min-h-11 px-4">
              {zurueck.text}
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
