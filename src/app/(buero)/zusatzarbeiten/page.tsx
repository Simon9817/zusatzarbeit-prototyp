import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { OhneFreigabe, ZusatzStempel } from "@/components/status";
import { LeerZustand } from "@/components/leer";
import type { ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { seit } from "@/lib/domain/zeit";

export const metadata: Metadata = { title: "Zusatzarbeiten" };

const GRUPPEN: { key: string; text: string; status: ZusatzarbeitStatus[] }[] = [
  { key: "offen", text: "Offen", status: ["entwurf", "beim_kunden", "keine_antwort"] },
  { key: "freigegeben", text: "Freigegeben", status: ["freigegeben"] },
  { key: "erledigt", text: "Erledigt", status: ["erledigt"] },
  { key: "unterschrieben", text: "Unterschrieben", status: ["unterschrieben"] },
  { key: "abrechnungsbereit", text: "Abrechnungsbereit", status: ["abrechnungsbereit"] },
  { key: "uebergeben", text: "Übergeben", status: ["uebergeben"] },
  { key: "abgelehnt", text: "Abgelehnt", status: ["abgelehnt"] },
];

type Zeile = {
  id: string;
  titel: string;
  status: ZusatzarbeitStatus;
  ohne_vorherige_freigabe: boolean;
  erstellt_am: string;
  freigabe_angefragt_am: string | null;
  baustellen: { bezeichnung: string; kunden: { name: string } };
  mitarbeiter: { name: string } | null;
};

export default async function Zusatzarbeiten({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const { data } = await db
    .from("zusatzarbeiten")
    .select("id, titel, status, ohne_vorherige_freigabe, erstellt_am, freigabe_angefragt_am, baustellen(bezeichnung, kunden(name)), mitarbeiter(name)")
    .eq("betrieb_id", s.betriebId)
    .order("erstellt_am", { ascending: false })
    .limit(300);
  const alle = (data ?? []) as unknown as Zeile[];
  const gruppe = GRUPPEN.find((g) => g.key === status) ?? GRUPPEN[0];
  const liste = alle.filter((z) => gruppe.status.includes(z.status));

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <LiveAktualisierung url={e.NEXT_PUBLIC_SUPABASE_URL} schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY} betriebId={s.betriebId} tabellen={["zusatzarbeiten", "freigaben"]} />
      <h1 className="text-3xl font-bold tracking-tight">Zusatzarbeiten</h1>
      <p className="mt-1 text-tinte-2">Von der Freigabe bis zur Übergabe an die Abrechnung.</p>
      <nav aria-label="Status" className="mt-5 flex gap-1 overflow-x-auto border-b border-linie">
        {GRUPPEN.map((g) => {
          const n = alle.filter((z) => g.status.includes(z.status)).length;
          const aktiv = g.key === gruppe.key;
          return (
            <Link
              key={g.key}
              href={`/zusatzarbeiten?status=${g.key}`}
              aria-current={aktiv ? "page" : undefined}
              className={`flex min-h-11 shrink-0 items-center gap-2 border-b-[3px] px-3 no-underline ${aktiv ? "border-tinte font-semibold" : "border-transparent text-tinte-2"}`}
            >
              {g.text} <span className="zahl text-xs">{n}</span>
            </Link>
          );
        })}
      </nav>
      <section className="blatt mt-4" aria-label={gruppe.text}>
        {liste.length ? (
          <ul className="divide-y divide-linie">
            {liste.map((z) => (
              <li key={z.id}>
                <Link href={`/zusatzarbeiten/${z.id}`} className="grid gap-1 px-4 py-3 no-underline hover:bg-durchschlag-hell sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="font-semibold">{z.titel}</p>
                    <p className="text-sm text-tinte-2">
                      {z.baustellen.kunden.name} · {z.baustellen.bezeichnung} · {z.mitarbeiter?.name ?? "–"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {z.ohne_vorherige_freigabe && <OhneFreigabe />}
                    <ZusatzStempel status={z.status} />
                    {z.status === "beim_kunden" && z.freigabe_angefragt_am && <span className="text-sm text-tinte-2">seit {seit(z.freigabe_angefragt_am)}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-4">
            <LeerZustand titel={`Nichts unter „${gruppe.text}“`} text="Zusatzarbeiten entstehen, wenn ein Monteur sie per Nachricht meldet." />
          </div>
        )}
      </section>
    </main>
  );
}
