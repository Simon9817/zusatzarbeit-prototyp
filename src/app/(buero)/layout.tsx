import Link from "next/link";
import { headers } from "next/headers";
import { sitzung } from "@/lib/db/server";
import { beispielModus } from "@/lib/env";
import { abmelden } from "@/app/anmelden/actions";
import { Navigation } from "./navigation";
import { LiveAktualisierung } from "@/components/live";
import { env } from "@/lib/env";

export default async function BueroLayout({ children }: { children: React.ReactNode }) {
  const s = await sitzung();
  const beispiel = beispielModus();
  // In der Vorführung (/demo) läuft das Büro in einem Rahmen: dort ohne Kopf und Hinweisbalken,
  // die Vorführseite zeigt beides selbst.
  const imRahmen = (await headers()).get("sec-fetch-dest") === "iframe";
  if (imRahmen) {
    const e = env();
    return (
      <div className="min-h-dvh">
        {/* In der Vorführung soll jede Büro-Ansicht sofort mitziehen, wenn links etwas passiert. */}
        <LiveAktualisierung
          url={e.NEXT_PUBLIC_SUPABASE_URL}
          schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
          betriebId={s.betriebId}
          tabellen={["berichte", "verarbeitung_jobs", "stunden", "material", "zusatzarbeiten", "unterschriften", "freigaben"]}
        />
        {children}
      </div>
    );
  }
  return (
    <div className="min-h-dvh">
      <header className="border-b-4 border-tinte bg-blatt">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/heute" className="flex items-baseline gap-2 no-underline">
            <span className="text-lg font-bold tracking-tight">Regiebuch</span>
            <span className="feldname hidden sm:inline">{s.betriebName}</span>
          </Link>
          <Navigation />
          <form action={abmelden} className="ml-auto">
            <button className="text-sm text-tinte-2 underline underline-offset-4 hover:text-tinte" type="submit">
              Abmelden
            </button>
          </form>
        </div>
      </header>
      {(beispiel.ki || beispiel.sprache) && (
        <div className="border-b border-warnung/40 bg-warnung-hell">
          <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-warnung">
            <strong>Beispielmodus:</strong>{" "}
            {beispiel.ki && "Keine echte KI angeschlossen, Auswertung per einfacher Mustererkennung. "}
            {beispiel.sprache && "Keine Spracherkennung angeschlossen. "}
            Antworten sind gekennzeichnet.
          </p>
        </div>
      )}
      {children}
    </div>
  );
}
