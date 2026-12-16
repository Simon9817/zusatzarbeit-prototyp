import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env, beispielModus } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { ChatVerlauf, chatLaden } from "@/components/chat/verlauf";
import { Eingabe } from "@/components/chat/eingabe";
import { SZENARIEN } from "@/lib/demo/szenarien";
import { DEMO } from "@/lib/seed/demo";
import { Schritte } from "./schritte";
import { demoNeu } from "./aktionen";
import { RahmenNachladen, RegelmaessigNachladen } from "./rahmen";

export const metadata: Metadata = { title: "Vorführung" };

const ANSICHTEN = [
  { href: "/heute", text: "Heute" },
  { href: "/zusatzarbeiten", text: "Zusatzarbeiten" },
  { href: "/berichte", text: "Berichte" },
  { href: "/baustellen", text: "Baustellen" },
  { href: "/stunden", text: "Stunden" },
  { href: "/uebergabe", text: "Übergabe" },
];

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{
    szenario?: string;
    zurueckgesetzt?: string;
    fehler?: string;
  }>;
}) {
  const p = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const { data: betrieb } = await db
    .from("betriebe")
    .select("gewerk")
    .eq("id", s.betriebId)
    .single();
  const gewerk = betrieb?.gewerk === "shk" ? "shk" : "elektro";
  const szenarien = SZENARIEN.filter((x) => x.gewerk === gewerk);
  const szenario = szenarien.find((x) => x.id === p.szenario) ?? szenarien[0];
  const { data: ma } = await db
    .from("mitarbeiter")
    .select("id, name, telefon")
    .eq("betrieb_id", s.betriebId)
    .eq("name", szenario.monteur)
    .maybeSingle();
  const chat = ma ? await chatLaden(db, s.betriebId, ma.id, 40) : null;
  const istDemo = Object.values(DEMO).some(
    (d) => d.betrieb.name === s.betriebName,
  );
  const beispiel = beispielModus();

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <LiveAktualisierung
        url={e.NEXT_PUBLIC_SUPABASE_URL}
        schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
        betriebId={s.betriebId}
        tabellen={["nachrichten", "verarbeitung_jobs"]}
      />
      <RegelmaessigNachladen />
      <RahmenNachladen
        stand={`${chat?.verlauf[0]?.id ?? ""}-${chat?.schreibt ?? false}`}
      />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-4 border-tinte bg-blatt px-4 py-2">
        <div className="min-w-0">
          <p className="feldname">Vorführung · {s.betriebName}</p>
          <p className="font-bold">
            Links das Handy des Monteurs, rechts das Büro
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {istDemo && (
            <form action={demoNeu}>
              <input type="hidden" name="szenario" value={szenario.id} />
              <button className="knopf min-h-10 px-3 text-sm" type="submit">
                Demo zurücksetzen
              </button>
            </form>
          )}
          <Link href="/heute" className="knopf min-h-10 px-3 text-sm">
            Vorführung beenden
          </Link>
        </div>
      </header>
      {(beispiel.ki || p.zurueckgesetzt || p.fehler) && (
        <div className="border-b border-linie px-4 py-1.5 text-sm">
          {p.zurueckgesetzt && (
            <span className="mr-4 text-ok">
              Demo zurückgesetzt: Ausgangsdaten mit zwei Wochen Verlauf.
            </span>
          )}
          {p.fehler && (
            <span className="mr-4 text-fehler">
              Zurücksetzen geht nur bei den erfundenen Demo-Betrieben.
            </span>
          )}
          {beispiel.ki && (
            <span className="text-warnung">
              Beispielmodus: Auswertung ohne echte KI, Antworten sind
              gekennzeichnet.
            </span>
          )}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(22rem,28rem)_minmax(0,1fr)] xl:grid-cols-[minmax(40rem,46rem)_minmax(0,1fr)]">
        {/* Links: Szenario und Handy */}
        {/* Ab 1280 px: Schritte und Handy nebeneinander, damit nichts gescrollt werden muss. */}
        <section
          aria-label="Monteur"
          className="flex min-h-0 flex-col gap-3 overflow-y-auto border-linie bg-papier p-3 lg:border-r-2 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:overflow-hidden"
        >
          <div className="flex min-h-0 flex-col gap-3 xl:overflow-y-auto xl:pr-1">
            <nav aria-label="Szenario wählen" className="flex flex-wrap gap-2">
              {szenarien.map((x) => (
                <Link
                  key={x.id}
                  href={`/demo?szenario=${x.id}`}
                  aria-current={x.id === szenario.id ? "true" : undefined}
                  className={`knopf min-h-10 px-3 text-sm ${x.id === szenario.id ? "knopf-haupt" : ""}`}
                >
                  {x.titel}
                </Link>
              ))}
            </nav>
            <details open className="blatt p-3">
              <summary className="cursor-pointer font-semibold">
                {szenario.titel}{" "}
                <span className="font-normal text-tinte-2">
                  · {szenario.monteur}
                </span>
              </summary>
              <p className="mt-1 text-sm text-tinte-2">{szenario.kurz}</p>
              <div className="mt-3">
                {ma ? (
                  <Schritte
                    szenario={szenario}
                    mitarbeiterId={ma.id}
                    zurueckgesetzt={p.zurueckgesetzt ?? null}
                  />
                ) : (
                  <p className="text-sm text-fehler">
                    Monteur {szenario.monteur} fehlt. Bitte Demo zurücksetzen.
                  </p>
                )}
              </div>
            </details>
          </div>

          {/* Neutrales Handy: bewusst ohne Logo oder Farben eines echten Messengers */}
          <div className="mx-auto flex w-full max-w-sm flex-col overflow-hidden rounded-[22px] border-[6px] border-tinte bg-[#e9e5da] shadow-lg xl:h-full xl:min-h-0">
            <div className="flex items-center justify-between bg-tinte px-4 py-2 text-blatt">
              <span className="font-semibold">Betriebs-Assistent</span>
              <span className="zahl text-xs opacity-80">{ma?.name}</span>
            </div>
            {chat && (
              <ChatVerlauf
                {...chat}
                linkZiel="rechts"
                hoehe="h-[24rem] xl:h-auto xl:min-h-0 xl:flex-1"
              />
            )}
            {ma && <Eingabe mitarbeiterId={ma.id} />}
          </div>
        </section>

        {/* Rechts: Büro (oder Kundenansicht, wenn ein Link im Chat angeklickt wird) */}
        <section
          aria-label="Büro"
          className="flex min-h-[80vh] flex-col lg:min-h-0"
        >
          <nav
            aria-label="Büro-Ansicht"
            className="flex gap-1 overflow-x-auto border-b border-linie bg-blatt px-2"
          >
            {ANSICHTEN.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                target="rechts"
                className="flex min-h-11 shrink-0 items-center px-3 font-medium text-tinte-2 no-underline hover:text-tinte"
              >
                {a.text}
              </Link>
            ))}
            <span className="ml-auto hidden shrink-0 items-center px-3 text-xs text-tinte-3 2xl:flex">
              Links aus dem Chat öffnen hier die Ansicht des Kunden.
            </span>
          </nav>
          <iframe
            name="rechts"
            title="Büro-Ansicht"
            src="/heute"
            className="min-h-0 w-full flex-1 bg-papier"
          />
        </section>
      </div>
    </div>
  );
}
