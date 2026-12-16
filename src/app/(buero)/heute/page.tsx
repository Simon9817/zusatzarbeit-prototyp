import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { BerichtStempel, OhneFreigabe, ZusatzStempel } from "@/components/status";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsText, seit } from "@/lib/domain/zeit";
import type { BerichtStatus, ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { after } from "next/server";
import { adminDb } from "@/lib/db/admin";
import { aufbewahrungAnwenden } from "@/lib/buero/loeschen";
import { auftragNeuStarten } from "../aktionen";

export const metadata: Metadata = { title: "Heute" };

type Zeile = {
  id: string;
  status: BerichtStatus;
  art: string;
  datum: string;
  version: number;
  aktualisiert_am: string;
  baustellen: { bezeichnung: string; kunden: { name: string } };
  mitarbeiter: { name: string } | null;
  stunden: { dauer_minuten: number }[];
};

type ZZeile = {
  id: string;
  titel: string;
  status: ZusatzarbeitStatus;
  ohne_vorherige_freigabe: boolean;
  freigabe_angefragt_am: string | null;
  erstellt_am: string;
  baustellen: { bezeichnung: string; kunden: { name: string } };
  mitarbeiter: { name: string } | null;
};

export default async function Heute() {
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  // Aufbewahrungsfrist nebenbei anwenden (nach dem Ausliefern der Seite).
  after(() => aufbewahrungAnwenden(adminDb(), s.betriebId).catch(() => console.error("Aufbewahrung fehlgeschlagen")));
  const [{ data: berichte }, { data: fehler }, { data: zusatz }] = await Promise.all([
    db
      .from("berichte")
      .select("id, status, art, datum, version, aktualisiert_am, baustellen(bezeichnung, kunden(name)), mitarbeiter(name), stunden(dauer_minuten)")
      .eq("betrieb_id", s.betriebId)
      .neq("status", "uebergeben")
      .order("aktualisiert_am", { ascending: false })
      .limit(100),
    db
      .from("verarbeitung_jobs")
      .select("id, fehler, erstellt_am, gegenstelle")
      .eq("betrieb_id", s.betriebId)
      .eq("status", "fehler")
      .order("erstellt_am"),
    db
      .from("zusatzarbeiten")
      .select("id, titel, status, ohne_vorherige_freigabe, freigabe_angefragt_am, erstellt_am, baustellen(bezeichnung, kunden(name)), mitarbeiter(name)")
      .eq("betrieb_id", s.betriebId)
      .or("status.in.(beim_kunden,keine_antwort),and(ohne_vorherige_freigabe.eq.true,status.in.(erledigt,unterschrieben))")
      .order("erstellt_am"),
  ]);
  const zs = (zusatz ?? []) as unknown as ZZeile[];
  const fehlendeFreigabe = zs.filter((x) => x.status === "beim_kunden" || x.status === "keine_antwort");
  const ohneFreigabe = zs.filter((x) => x.ohne_vorherige_freigabe && (x.status === "erledigt" || x.status === "unterschrieben"));
  const liste = (berichte ?? []) as unknown as Zeile[];
  const fehlendeUnterschrift = liste.filter((b) => b.art === "regie" && b.status === "bestaetigt");
  const zuPruefen = liste.filter((b) => b.status === "unterschrieben" || (b.art !== "regie" && b.status === "bestaetigt"));
  const abrechnungsbereit = liste.filter((b) => b.status === "geprueft");
  const offen = liste.filter((b) => b.status === "entwurf");
  const nichtsZuTun = !fehler?.length && !zuPruefen.length && !fehlendeFreigabe.length && !fehlendeUnterschrift.length && !ohneFreigabe.length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <LiveAktualisierung
        url={e.NEXT_PUBLIC_SUPABASE_URL}
        schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
        betriebId={s.betriebId}
        tabellen={["berichte", "verarbeitung_jobs", "stunden", "material", "zusatzarbeiten", "unterschriften", "freigaben"]}
      />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="feldname">{new Intl.DateTimeFormat("de-DE", { dateStyle: "full", timeZone: "Europe/Berlin" }).format(new Date())}</p>
          <h1 className="text-3xl font-bold tracking-tight">Heute</h1>
        </div>
        <p className="text-sm text-tinte-2">Was eine Entscheidung braucht, steht oben.</p>
      </div>

      {nichtsZuTun && (
        <div className="mb-6 border-l-4 border-ok bg-ok-hell p-4">
          <p className="font-semibold text-ok">Nichts zu entscheiden.</p>
          <p className="text-sm text-tinte-2">Neue Berichte erscheinen hier automatisch, sobald ein Monteur sie bestätigt.</p>
        </div>
      )}

      {!!fehler?.length && (
        <Abschnitt titel="Nachricht nicht verarbeitet" anzahl={fehler.length} signal>
          <ul className="divide-y divide-linie">
            {fehler.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">Nachricht von {f.gegenstelle} konnte nicht ausgewertet werden.</p>
                  <p className="text-sm text-tinte-2">
                    {new Date(f.erstellt_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })} · {f.fehler ?? "Unbekannter Fehler"}
                  </p>
                </div>
                <form action={auftragNeuStarten.bind(null, f.id)}>
                  <button className="knopf" type="submit">
                    Erneut versuchen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}

      {fehlendeFreigabe.length > 0 && (
        <Abschnitt titel="Fehlende Freigabe" anzahl={fehlendeFreigabe.length} signal>
          <ZusatzListe liste={fehlendeFreigabe} />
        </Abschnitt>
      )}

      {ohneFreigabe.length > 0 && (
        <Abschnitt titel="Ohne vorherige Freigabe ausgeführt" anzahl={ohneFreigabe.length} signal>
          <ZusatzListe liste={ohneFreigabe} />
        </Abschnitt>
      )}

      {fehlendeUnterschrift.length > 0 && (
        <Abschnitt titel="Fehlende Unterschrift" anzahl={fehlendeUnterschrift.length} signal>
          <BerichtListe liste={fehlendeUnterschrift} handlung="Ansehen" />
        </Abschnitt>
      )}

      <Abschnitt titel="Zu prüfen" anzahl={zuPruefen.length} signal={zuPruefen.length > 0}>
        {zuPruefen.length ? (
          <BerichtListe liste={zuPruefen} handlung="Prüfen" />
        ) : (
          <div className="p-4">
            <LeerZustand titel="Keine Berichte zu prüfen" text="Bestätigte Berichte der Monteure landen hier." />
          </div>
        )}
      </Abschnitt>

      <Abschnitt titel="Abrechnungsbereit" anzahl={abrechnungsbereit.length}>
        {abrechnungsbereit.length ? (
          <BerichtListe liste={abrechnungsbereit} handlung="Ansehen" />
        ) : (
          <div className="p-4">
            <LeerZustand titel="Noch nichts abrechnungsbereit" text="Geprüfte Berichte erscheinen hier." />
          </div>
        )}
      </Abschnitt>

      <Abschnitt titel="Beim Monteur noch offen" anzahl={offen.length}>
        {offen.length ? (
          <BerichtListe liste={offen} handlung="Ansehen" />
        ) : (
          <div className="p-4">
            <LeerZustand titel="Nichts offen" text="Hier stehen Berichte, bei denen der Bot noch auf eine Antwort wartet." />
          </div>
        )}
      </Abschnitt>
    </main>
  );
}

function Abschnitt({ titel, anzahl, signal, children }: { titel: string; anzahl: number; signal?: boolean; children: React.ReactNode }) {
  const kennung = `h-${titel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className={`blatt mb-6 ${signal ? "blatt-signal" : ""}`} aria-labelledby={kennung}>
      <h2 id={kennung} className="zeile flex items-center gap-3 px-4 py-3 text-lg font-semibold">
        {titel}
        <span className={`zahl rounded-sm px-2 text-sm ${signal ? "bg-signal text-white" : "bg-papier text-tinte-2"}`}>{anzahl}</span>
      </h2>
      {children}
    </section>
  );
}

function BerichtListe({ liste, handlung }: { liste: Zeile[]; handlung: string }) {
  return (
    <ul className="divide-y divide-linie">
      {liste.map((b) => {
        const minuten = b.stunden.reduce((sum, s) => sum + s.dauer_minuten, 0);
        return (
          <li key={b.id}>
            <Link
              href={`/berichte/${b.id}`}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 no-underline hover:bg-durchschlag-hell sm:grid-cols-[1fr_8rem_14rem_auto]"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold">{b.baustellen.kunden.name}</p>
                <p className="truncate text-sm text-tinte-2">
                  {b.art === "regie" ? "Regiebericht" : "Tagesbericht"} · {b.baustellen.bezeichnung}
                </p>
              </div>
              <p className="zahl hidden text-sm sm:block">
                {datumDeutsch(b.datum)}
                <br />
                <span className="text-tinte-2">{minuten ? minutenAlsText(minuten) : "–"}</span>
              </p>
              <div className="hidden sm:block">
                <BerichtStempel status={b.status} />
                <p className="mt-1 text-sm text-tinte-2">{b.mitarbeiter?.name}</p>
              </div>
              <span className="knopf min-h-10 px-3 text-sm">{handlung}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ZusatzListe({ liste }: { liste: ZZeile[] }) {
  return (
    <ul className="divide-y divide-linie">
      {liste.map((z) => (
        <li key={z.id}>
          <Link
            href={`/zusatzarbeiten/${z.id}`}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 no-underline hover:bg-durchschlag-hell sm:grid-cols-[1fr_14rem_auto]"
          >
            <div className="min-w-0">
              <p className="truncate font-semibold">{z.baustellen.kunden.name}</p>
              <p className="truncate text-sm text-tinte-2">
                {z.titel} · {z.mitarbeiter?.name ?? "–"}
              </p>
            </div>
            <div className="hidden flex-wrap items-center gap-2 sm:flex">
              {z.ohne_vorherige_freigabe ? <OhneFreigabe /> : <ZusatzStempel status={z.status} />}
              {z.status === "beim_kunden" && z.freigabe_angefragt_am && <span className="text-sm text-tinte-2">seit {seit(z.freigabe_angefragt_am)}</span>}
            </div>
            <span className="knopf min-h-10 px-3 text-sm">Ansehen</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
