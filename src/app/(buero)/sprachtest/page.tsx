import type { Metadata } from "next";
import { sprachDienste } from "@/lib/providers";
import { Sprachtest } from "./sprachtest";

export const metadata: Metadata = { title: "Sprachtest" };

export default function SprachtestSeite() {
  const dienste = sprachDienste().map((d) => `${d.name} (${d.modell})`);
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <p className="feldname">Einstellungen</p>
      <h1 className="text-3xl font-bold">Sprachtest</h1>
      <p className="mt-2 max-w-3xl text-tinte-2">
        Bis zu 10 echte Sprachnachrichten hochladen und dazu schreiben, was wirklich gesagt wurde. Jede Aufnahme geht an alle angeschlossenen
        Sprachdienste. Gezählt werden die Wortfehler und vor allem, ob Zahlen und Fachwörter (Material, Kunden, Mitarbeiter) richtig ankommen.
      </p>
      <p className="mt-3 max-w-3xl text-sm text-tinte-2">
        Aufnahmen werden nicht gespeichert, aber zur Auswertung an die Dienste geschickt. Bitte nur Aufnahmen verwenden, bei denen die Sprecher
        einverstanden sind.
      </p>
      {dienste.length === 0 ? (
        <div className="blatt mt-6 p-5" role="status">
          <p className="font-semibold">Noch kein Sprachdienst angeschlossen.</p>
          <p className="mt-1 text-sm text-tinte-2">
            Dafür in Vercel unter Environment Variables <code>MISTRAL_API_KEY</code> und/oder <code>DEEPGRAM_API_KEY</code> als Secret eintragen und neu
            veröffentlichen (Redeploy). Mit beiden Schlüsseln werden die Dienste direkt verglichen.
          </p>
        </div>
      ) : (
        <Sprachtest dienste={dienste} />
      )}
    </main>
  );
}
