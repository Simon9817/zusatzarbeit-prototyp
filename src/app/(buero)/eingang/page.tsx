import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { LeerZustand } from "@/components/leer";
import { auftragNeuStarten } from "../aktionen";

export const metadata: Metadata = { title: "Eingang" };

type Zeile = {
  id: string;
  typ: "text" | "sprache" | "bild";
  kanal: string;
  text: string | null;
  transkript: string | null;
  gegenstelle: string;
  empfangen_am: string;
  mitarbeiter: { name: string } | null;
  verarbeitung_jobs: { id: string; status: "offen" | "laeuft" | "fertig" | "fehler"; fehler: string | null; versuche: number } | null;
  bericht_nachrichten: { bericht_id: string }[];
};

const STATUS = {
  offen: { text: "Wartet", klasse: "text-tinte-2" },
  laeuft: { text: "Wird verarbeitet", klasse: "text-durchschlag" },
  fertig: { text: "Verarbeitet", klasse: "text-ok" },
  fehler: { text: "Fehler", klasse: "text-fehler" },
} as const;

export default async function Eingang({ searchParams }: { searchParams: Promise<{ nur?: string }> }) {
  const { nur } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const nurFehler = nur === "fehler";
  let q = db
    .from("nachrichten")
    .select("id, typ, kanal, text, transkript, gegenstelle, empfangen_am, mitarbeiter(name), verarbeitung_jobs" + (nurFehler ? "!inner" : "") + "(id, status, fehler, versuche), bericht_nachrichten(bericht_id)")
    .eq("betrieb_id", s.betriebId)
    .eq("richtung", "eingang")
    .order("empfangen_am", { ascending: false })
    .limit(150);
  if (nurFehler) q = q.eq("verarbeitung_jobs.status", "fehler");
  const [{ data }, { count: fehlerAnzahl }] = await Promise.all([
    q,
    db.from("verarbeitung_jobs").select("id", { count: "exact", head: true }).eq("betrieb_id", s.betriebId).eq("status", "fehler"),
  ]);
  const liste = (data ?? []) as unknown as Zeile[];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <LiveAktualisierung url={e.NEXT_PUBLIC_SUPABASE_URL} schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY} betriebId={s.betriebId} tabellen={["nachrichten", "verarbeitung_jobs"]} />
      <h1 className="text-3xl font-bold tracking-tight">Eingang</h1>
      <p className="mt-1 text-tinte-2">Alle Nachrichten der Monteure im Original, mit Stand der Verarbeitung.</p>
      <nav aria-label="Filter" className="mt-5 flex gap-1 border-b border-linie">
        {[
          { key: "", text: "Alle", n: null },
          { key: "fehler", text: "Fehler", n: fehlerAnzahl ?? 0 },
        ].map((t) => {
          const aktiv = (t.key === "fehler") === nurFehler;
          return (
            <Link
              key={t.key}
              href={t.key ? `/eingang?nur=${t.key}` : "/eingang"}
              aria-current={aktiv ? "page" : undefined}
              className={`flex min-h-11 items-center gap-2 border-b-[3px] px-3 no-underline ${aktiv ? "border-tinte font-semibold" : "border-transparent text-tinte-2"}`}
            >
              {t.text} {t.n !== null && <span className={`zahl text-xs ${t.n ? "text-fehler" : ""}`}>{t.n}</span>}
            </Link>
          );
        })}
      </nav>
      <section className="blatt mt-4" aria-label="Nachrichten">
        {liste.length ? (
          <ul className="divide-y divide-linie">
            {liste.map((n) => {
              const job = n.verarbeitung_jobs;
              const st = job ? STATUS[job.status] : null;
              const inhalt = n.transkript ?? n.text;
              return (
                <li key={n.id} className="grid gap-2 px-4 py-3 md:grid-cols-[10rem_1fr_auto] md:items-start md:gap-4">
                  <div className="text-sm">
                    <p className="font-semibold">{n.mitarbeiter?.name ?? "Unbekannte Nummer"}</p>
                    <p className="zahl text-tinte-2">{new Date(n.empfangen_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" })}</p>
                    <p className="text-tinte-3">{n.kanal === "simulator" ? "Chat-Simulator" : "WhatsApp"}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="feldname">{n.typ === "sprache" ? "Sprachnachricht" + (n.transkript ? " (Abschrift)" : "") : n.typ === "bild" ? "Foto" : "Text"}</p>
                    <p className="whitespace-pre-line break-words">{inhalt ?? <span className="text-tinte-3">ohne Text</span>}</p>
                    {job?.status === "fehler" && <p className="mt-1 text-sm text-fehler">{job.fehler ?? "Unbekannter Fehler"} · {job.versuche} Versuche</p>}
                    {n.bericht_nachrichten.length > 0 && (
                      <p className="mt-1 text-sm">
                        {n.bericht_nachrichten.map((b, i) => (
                          <Link key={b.bericht_id} href={`/berichte/${b.bericht_id}`} className="mr-3">
                            Zum Bericht{n.bericht_nachrichten.length > 1 ? ` ${i + 1}` : ""}
                          </Link>
                        ))}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {st && <span className={`stempel ${st.klasse}`}>{st.text}</span>}
                    {job?.status === "fehler" && (
                      <form action={auftragNeuStarten.bind(null, job.id)}>
                        <button className="knopf" type="submit">
                          Erneut versuchen
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-4">
            <LeerZustand titel={nurFehler ? "Keine Fehler" : "Noch keine Nachrichten"} text={nurFehler ? "Alle Nachrichten wurden verarbeitet." : "Nachrichten kommen über den Chat-Simulator oder später über WhatsApp."} />
          </div>
        )}
      </section>
    </main>
  );
}
