import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { AktionFormular, Feld } from "@/components/aktion-formular";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsText } from "@/lib/domain/zeit";
import { baustelleAnlegen } from "./aktionen";

export const metadata: Metadata = { title: "Baustellen" };

type Zeile = {
  id: string;
  bezeichnung: string;
  adresse: string | null;
  auftragsnummer: string | null;
  status: "aktiv" | "abgeschlossen";
  kunden: { id: string; name: string };
  berichte: { id: string; datum: string; status: string; stunden: { dauer_minuten: number }[] }[];
  zusatzarbeiten: { id: string; status: string }[];
};

export default async function Baustellen({ searchParams }: { searchParams: Promise<{ status?: string; geloescht?: string }> }) {
  const { status, geloescht } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const zeige = status === "abgeschlossen" ? "abgeschlossen" : "aktiv";
  const [{ data }, { data: kunden }] = await Promise.all([
    db
      .from("baustellen")
      .select("id, bezeichnung, adresse, auftragsnummer, status, kunden(id, name), berichte(id, datum, status, stunden(dauer_minuten)), zusatzarbeiten(id, status)")
      .eq("betrieb_id", s.betriebId)
      .order("erstellt_am", { ascending: false }),
    db.from("kunden").select("id, name").eq("betrieb_id", s.betriebId).order("name"),
  ]);
  const alle = (data ?? []) as unknown as Zeile[];
  const liste = alle.filter((b) => b.status === zeige);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Baustellen</h1>
          <p className="mt-1 text-tinte-2">Der Bot ordnet Nachrichten nur aktiven Baustellen zu.</p>
        </div>
        <details className="w-full sm:w-auto">
          <summary className="knopf knopf-haupt w-full cursor-pointer list-none sm:w-auto">+ Neue Baustelle</summary>
          <div className="blatt mt-3 p-4 sm:absolute sm:right-4 sm:z-10 sm:w-[32rem]">
            <AktionFormular aktion={baustelleAnlegen} knopf="Baustelle anlegen" knopfKlasse="knopf knopf-haupt">
              <div className="grid gap-3">
                <Feld label="Kunde">
                  <select name="kunde_id" className="eingabe" defaultValue="neu">
                    <option value="neu">Neuer Kunde …</option>
                    {(kunden ?? []).map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </Feld>
                <Feld label="Name neuer Kunde" hinweis="Nur ausfüllen, wenn oben „Neuer Kunde“ gewählt ist.">
                  <input name="kunde_name" className="eingabe" />
                </Feld>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Feld label="Ansprechpartner">
                    <input name="ansprechpartner" className="eingabe" />
                  </Feld>
                  <Feld label="Telefon Kunde">
                    <input name="kunde_telefon" className="eingabe" />
                  </Feld>
                </div>
                <Feld label="Bezeichnung der Baustelle">
                  <input name="bezeichnung" className="eingabe" required placeholder="z. B. Bad EG, Heizungstausch" />
                </Feld>
                <Feld label="Adresse">
                  <input name="adresse" className="eingabe" />
                </Feld>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Feld label="Auftragsnummer" hinweis="Optional, für den Export.">
                    <input name="auftragsnummer" className="eingabe" />
                  </Feld>
                  <Feld label="Suchbegriffe" hinweis="Kommagetrennt, z. B. Straße, Nachname.">
                    <input name="suchbegriffe" className="eingabe" />
                  </Feld>
                </div>
              </div>
            </AktionFormular>
          </div>
        </details>
      </div>

      {geloescht && (
        <p role="status" className="mt-4 border-l-4 border-ok bg-ok-hell p-3 text-sm">
          {geloescht === "kunde" ? "Der Kunde und alle seine Baustellen wurden gelöscht." : "Die Baustelle wurde gelöscht."}
        </p>
      )}

      <nav aria-label="Status" className="mt-5 flex gap-1 border-b border-linie">
        {(["aktiv", "abgeschlossen"] as const).map((st) => (
          <Link
            key={st}
            href={`/baustellen?status=${st}`}
            aria-current={st === zeige ? "page" : undefined}
            className={`flex min-h-11 items-center gap-2 border-b-[3px] px-3 no-underline ${st === zeige ? "border-tinte font-semibold" : "border-transparent text-tinte-2"}`}
          >
            {st === "aktiv" ? "Aktiv" : "Abgeschlossen"} <span className="zahl text-xs">{alle.filter((b) => b.status === st).length}</span>
          </Link>
        ))}
      </nav>

      <section className="blatt mt-4" aria-label="Baustellen">
        {liste.length ? (
          <ul className="divide-y divide-linie">
            {liste.map((b) => {
              const minuten = b.berichte.flatMap((r) => r.stunden).reduce((a, x) => a + x.dauer_minuten, 0);
              const letzter = b.berichte.map((r) => r.datum).sort().at(-1);
              const offeneZusatz = b.zusatzarbeiten.filter((z) => ["entwurf", "beim_kunden", "keine_antwort"].includes(z.status)).length;
              return (
                <li key={b.id}>
                  <Link href={`/baustellen/${b.id}`} className="grid gap-2 px-4 py-3 no-underline hover:bg-durchschlag-hell sm:grid-cols-[1fr_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {b.kunden.name} · {b.bezeichnung}
                      </p>
                      <p className="text-sm text-tinte-2">
                        {[b.adresse, b.auftragsnummer && `Auftrag ${b.auftragsnummer}`].filter(Boolean).join(" · ") || "Keine Adresse"}
                      </p>
                    </div>
                    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm sm:justify-end">
                      <Kennzahl name="Berichte" wert={String(b.berichte.length)} />
                      <Kennzahl name="Stunden" wert={minutenAlsText(minuten)} />
                      <Kennzahl name="Zuletzt" wert={letzter ? datumDeutsch(letzter) : "–"} />
                      {offeneZusatz > 0 && <span className="stempel text-signal">{offeneZusatz} Freigabe offen</span>}
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-4">
            <LeerZustand titel={zeige === "aktiv" ? "Keine aktiven Baustellen" : "Keine abgeschlossenen Baustellen"} text="Neue Baustellen legen Sie oben rechts an." />
          </div>
        )}
      </section>
    </main>
  );
}

function Kennzahl({ name, wert }: { name: string; wert: string }) {
  return (
    <div>
      <dt className="feldname">{name}</dt>
      <dd className="zahl">{wert}</dd>
    </div>
  );
}
