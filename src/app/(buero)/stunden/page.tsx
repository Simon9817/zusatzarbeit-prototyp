import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, heuteIso, minutenAlsDezimal } from "@/lib/domain/zeit";
import { WOCHENTAG_KURZ, kalenderwoche, tageAddieren, wochenbeginn, wochentage } from "@/lib/domain/woche";

export const metadata: Metadata = { title: "Stunden" };

type Zeile = {
  datum: string;
  dauer_minuten: number;
  mitarbeiter_id: string | null;
  mitarbeiter_name: string | null;
  unsicher: boolean;
  berichte: { id: string; status: string; baustelle_id: string; baustellen: { bezeichnung: string; kunden: { name: string } } };
};

type Matrix = { schluessel: string; titel: string; link?: string; tage: Map<string, { min: number; offen: boolean }>; summe: number };

function matrix(zeilen: Zeile[], schluessel: (z: Zeile) => string, titel: (z: Zeile) => string, link?: (z: Zeile) => string): Matrix[] {
  const m = new Map<string, Matrix>();
  for (const z of zeilen) {
    const k = schluessel(z);
    const e = m.get(k) ?? { schluessel: k, titel: titel(z), link: link?.(z), tage: new Map(), summe: 0 };
    const t = e.tage.get(z.datum) ?? { min: 0, offen: false };
    t.min += z.dauer_minuten;
    t.offen ||= z.berichte.status === "entwurf" || z.unsicher;
    e.tage.set(z.datum, t);
    e.summe += z.dauer_minuten;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => a.titel.localeCompare(b.titel, "de"));
}

export default async function Stunden({ searchParams }: { searchParams: Promise<{ woche?: string; baustelle?: string }> }) {
  const { woche, baustelle } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const montag = wochenbeginn(woche && /^\d{4}-\d{2}-\d{2}$/.test(woche) ? woche : heuteIso());
  const tage = wochentage(montag);
  const sonntag = tage[6];
  const baustelleId = baustelle && /^[0-9a-f-]{36}$/.test(baustelle) ? baustelle : null;

  let q = db
    .from("stunden")
    .select("datum, dauer_minuten, mitarbeiter_id, mitarbeiter_name, unsicher, berichte!inner(id, status, baustelle_id, baustellen(bezeichnung, kunden(name)))")
    .eq("betrieb_id", s.betriebId)
    .gte("datum", montag)
    .lte("datum", sonntag);
  if (baustelleId) q = q.eq("berichte.baustelle_id", baustelleId);
  const { data } = await q;
  const zeilen = (data ?? []) as unknown as Zeile[];

  const proPerson = matrix(
    zeilen,
    (z) => z.mitarbeiter_id ?? `name:${z.mitarbeiter_name ?? "?"}`,
    (z) => z.mitarbeiter_name ?? "Ohne Namen",
  );
  const proBaustelle = matrix(
    zeilen,
    (z) => z.berichte.baustelle_id,
    (z) => `${z.berichte.baustellen.kunden.name}, ${z.berichte.baustellen.bezeichnung}`,
    (z) => `/baustellen/${z.berichte.baustelle_id}`,
  );
  const gesamt = zeilen.reduce((a, z) => a + z.dauer_minuten, 0);
  const filter = baustelleId ? `&baustelle=${baustelleId}` : "";
  const csvUrl = `/api/export/stunden?von=${montag}&bis=${sonntag}${baustelleId ? `&baustelle=${baustelleId}` : ""}`;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="feldname">
            KW {kalenderwoche(montag)} · {datumDeutsch(montag)} bis {datumDeutsch(sonntag)}
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Stunden</h1>
          {baustelleId && proBaustelle[0] && (
            <p className="mt-1 text-tinte-2">
              Nur {proBaustelle[0].titel} · <Link href={`/stunden?woche=${montag}`}>alle Baustellen zeigen</Link>
            </p>
          )}
        </div>
        <nav aria-label="Woche wechseln" className="flex flex-wrap gap-2">
          <Link className="knopf" href={`/stunden?woche=${tageAddieren(montag, -7)}${filter}`}>
            ← Vorwoche
          </Link>
          <Link className="knopf" href={`/stunden?woche=${heuteIso()}${filter}`}>
            Diese Woche
          </Link>
          <Link className="knopf" href={`/stunden?woche=${tageAddieren(montag, 7)}${filter}`}>
            Nächste →
          </Link>
          <a className="knopf knopf-haupt" href={csvUrl} download>
            CSV dieser Woche
          </a>
        </nav>
      </div>

      {zeilen.length === 0 ? (
        <div className="mt-6">
          <LeerZustand titel="Keine Stunden in dieser Woche" text="Stunden entstehen aus den Berichten der Monteure." />
        </div>
      ) : (
        <>
          <Tabelle titel="Je Person" zeilen={proPerson} tage={tage} gesamt={gesamt} />
          <Tabelle titel="Je Baustelle" zeilen={proBaustelle} tage={tage} gesamt={gesamt} />
          <p className="mt-3 text-sm text-tinte-2">
            Angaben in Stunden (dezimal). <span className="font-semibold text-warnung">*</span> = enthält Zeiten aus noch nicht bestätigten Berichten oder unsichere Angaben.
          </p>
        </>
      )}
    </main>
  );
}

function Tabelle({ titel, zeilen, tage, gesamt }: { titel: string; zeilen: Matrix[]; tage: string[]; gesamt: number }) {
  return (
    <section className="blatt mt-6" aria-label={titel}>
      <h2 className="px-4 pt-3 text-xl font-bold">{titel}</h2>
      <div className="overflow-x-auto">
        <table className="mt-2 w-full min-w-[44rem] border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-tinte text-left">
              <th scope="col" className="px-4 py-2 font-semibold">
                {titel === "Je Person" ? "Person" : "Baustelle"}
              </th>
              {tage.map((t, i) => (
                <th key={t} scope="col" className={`px-2 py-2 text-right font-semibold ${i >= 5 ? "text-tinte-3" : ""}`}>
                  {WOCHENTAG_KURZ[i]} <span className="zahl block text-xs font-normal text-tinte-3">{datumDeutsch(t).slice(0, 6)}</span>
                </th>
              ))}
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Summe
              </th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.schluessel} className="border-b border-linie">
                <th scope="row" className="max-w-[18rem] px-4 py-2 text-left font-medium">
                  {z.link ? <Link href={z.link}>{z.titel}</Link> : z.titel}
                </th>
                {tage.map((t) => {
                  const c = z.tage.get(t);
                  return (
                    <td key={t} className="zahl px-2 py-2 text-right">
                      {c ? (
                        <>
                          {minutenAlsDezimal(c.min)}
                          {c.offen && <span className="font-semibold text-warnung">*</span>}
                        </>
                      ) : (
                        <span className="text-tinte-3">–</span>
                      )}
                    </td>
                  );
                })}
                <td className="zahl px-4 py-2 text-right font-semibold">{minutenAlsDezimal(z.summe)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-tinte font-semibold">
              <th scope="row" className="px-4 py-2 text-left">
                Gesamt
              </th>
              {tage.map((t) => {
                const sum = zeilen.reduce((a, z) => a + (z.tage.get(t)?.min ?? 0), 0);
                return (
                  <td key={t} className="zahl px-2 py-2 text-right">
                    {sum ? minutenAlsDezimal(sum) : ""}
                  </td>
                );
              })}
              <td className="zahl px-4 py-2 text-right">{minutenAlsDezimal(gesamt)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
