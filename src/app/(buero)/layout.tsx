import Link from "next/link";
import { sitzung } from "@/lib/db/server";
import { beispielModus } from "@/lib/env";
import { abmelden } from "@/app/anmelden/actions";
import { Navigation } from "./navigation";

export default async function BueroLayout({ children }: { children: React.ReactNode }) {
  const s = await sitzung();
  const beispiel = beispielModus();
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
