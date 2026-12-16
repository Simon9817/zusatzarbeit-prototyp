import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsText } from "@/lib/domain/zeit";
import { alsUebergebenMarkieren } from "./aktionen";

export const metadata: Metadata = { title: "Übergabe" };

type Zeile = {
  id: string;
  art: "regie" | "tages";
  datum: string;
  version: number;
  taetigkeit: string | null;
  baustelle_id: string;
  baustellen: { bezeichnung: string; kunden: { name: string } };
  mitarbeiter: { name: string } | null;
  stunden: { dauer_minuten: number }[];
  material: { id: string }[];
};

const EXPORT_TEXT: Record<string, string> = { csv: "CSV", rechnungsentwurf: "Rechnungsentwurf", pdf: "PDF", hero_csv: "HERO-CSV" };

export default async function Uebergabe({ searchParams }: { searchParams: Promise<{ uebergeben?: string; fehler?: string }> }) {
  const { uebergeben, fehler } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const [{ data }, { count: ungeprueft }, { data: exporte }] = await Promise.all([
    db
      .from("berichte")
      .select("id, art, datum, version, taetigkeit, baustelle_id, baustellen(bezeichnung, kunden(name)), mitarbeiter(name), stunden(dauer_minuten), material(id)")
      .eq("betrieb_id", s.betriebId)
      .eq("status", "geprueft")
      .order("datum"),
    db.from("berichte").select("id", { count: "exact", head: true }).eq("betrieb_id", s.betriebId).in("status", ["bestaetigt", "unterschrieben"]),
    db.from("exporte").select("id, art, bericht_ids, erstellt_am, nutzer(name)").eq("betrieb_id", s.betriebId).neq("art", "pdf").order("erstellt_am", { ascending: false }).limit(8),
  ]);
  const liste = (data ?? []) as unknown as Zeile[];
  const gruppen = new Map<string, Zeile[]>();
  for (const b of liste) gruppen.set(b.baustelle_id, [...(gruppen.get(b.baustelle_id) ?? []), b]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="text-3xl font-bold tracking-tight">Übergabe an die Abrechnung</h1>
      <p className="mt-1 max-w-3xl text-tinte-2">
        Hier stehen alle geprüften Berichte. Wählen Sie aus, was abgerechnet werden soll, laden Sie CSV oder Rechnungsentwurf herunter und markieren Sie die Berichte danach als übergeben.
      </p>

      <div className="mt-4 border-l-4 border-durchschlag bg-durchschlag-hell p-3 text-sm">
        <p className="font-semibold">Hinweis zu HERO</p>
        <p className="mt-1">
          HERO bietet nach unserer Recherche keinen offenen Datei-Import für Stunden und Material, nur eine Programmierschnittstelle, für die HERO einen Schlüssel vergibt. Deshalb gibt es hier
          kein „HERO-Format“, sondern eine allgemeine CSV (Semikolon, Dezimalkomma) und einen Rechnungsentwurf als PDF zum Übertragen.
        </p>
      </div>

      {uebergeben && (
        <p role="status" className="mt-4 border-l-4 border-ok bg-ok-hell p-3 text-sm">
          {uebergeben === "0" ? "Es wurde nichts übergeben." : `${uebergeben} Bericht${uebergeben === "1" ? "" : "e"} als übergeben markiert.`}
        </p>
      )}
      {fehler && (
        <p role="alert" className="mt-4 border-l-4 border-fehler bg-fehler-hell p-3 text-sm text-fehler">
          {fehler === "bestaetigen" ? "Bitte zuerst bestätigen, dass die Berichte übertragen sind." : "Bitte mindestens einen Bericht auswählen."}
        </p>
      )}

      {liste.length === 0 ? (
        <div className="mt-6">
          <LeerZustand
            titel="Nichts abrechnungsbereit"
            text={ungeprueft ? `${ungeprueft} bestätigte Berichte warten noch auf die Prüfung im Büro (unter „Heute“).` : "Geprüfte Berichte erscheinen hier."}
          />
        </div>
      ) : (
        <form action="/api/export/abrechnung" method="get" className="mt-6">
          <div className="space-y-4">
            {[...gruppen.values()].map((g) => (
              <fieldset key={g[0].baustelle_id} className="blatt min-w-0">
                <legend className="sr-only">
                  {g[0].baustellen.kunden.name}, {g[0].baustellen.bezeichnung}
                </legend>
                <p className="zeile px-4 py-3 font-semibold">
                  <Link href={`/baustellen/${g[0].baustelle_id}`}>
                    {g[0].baustellen.kunden.name} · {g[0].baustellen.bezeichnung}
                  </Link>
                </p>
                <ul className="divide-y divide-linie">
                  {g.map((b) => (
                    <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                        <input type="checkbox" name="bericht" value={b.id} defaultChecked className="size-5 shrink-0" />
                        <span className="block min-w-0">
                          <span className="zahl text-sm text-tinte-2">{datumDeutsch(b.datum)}</span>{" "}
                          <span className="font-medium">{b.art === "tages" ? "Tagesbericht" : "Regiebericht"}</span>{" "}
                          <span className="text-sm text-tinte-2">
                            · {b.mitarbeiter?.name ?? "–"} · {minutenAlsText(b.stunden.reduce((a, x) => a + x.dauer_minuten, 0))} · {b.material.length} Material
                          </span>
                          {b.taetigkeit && <span className="block truncate text-sm text-tinte-2">{b.taetigkeit}</span>}
                        </span>
                      </label>
                      <a href={`/api/berichte/${b.id}/pdf`} target="_blank" rel="noopener" className="flex min-h-11 items-center pl-8 text-sm sm:pl-0">
                        PDF (Version {b.version})
                      </a>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>

          <div className="blatt mt-6 p-4">
            <p className="font-semibold">1. Herunterladen</p>
            <div className="mt-2 flex flex-wrap gap-3">
              <button className="knopf knopf-haupt" type="submit" name="format" value="csv">
                CSV herunterladen
              </button>
              <button className="knopf" type="submit" name="format" value="rechnung">
                Rechnungsentwurf (PDF)
              </button>
            </div>
            <p className="mt-2 text-sm text-tinte-2">
              Der Rechnungsentwurf rechnet Stunden mal Stundensatz und Material mal Preis aus der Materialliste, netto und ohne Umsatzsteuer. Er ist keine Rechnung.
            </p>
            <p className="mt-5 font-semibold">2. Als übergeben markieren</p>
            <label className="mt-2 flex items-start gap-2 text-sm">
              <input type="checkbox" name="bestaetigt" className="mt-0.5 size-5 shrink-0" />
              Die ausgewählten Berichte sind in die Abrechnung übertragen. Danach lassen sie sich nicht mehr ändern.
            </label>
            <button className="knopf mt-3" type="submit" formAction={alsUebergebenMarkieren}>
              Auswahl als übergeben markieren
            </button>
          </div>
        </form>
      )}

      {!!exporte?.length && (
        <section className="mt-8" aria-labelledby="verlauf">
          <h2 id="verlauf" className="text-xl font-bold">
            Letzte Exporte
          </h2>
          <ul className="blatt mt-2 divide-y divide-linie text-sm">
            {exporte.map((x) => (
              <li key={x.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span>
                  {EXPORT_TEXT[x.art] ?? x.art} · {(x.bericht_ids as string[]).length} Berichte
                </span>
                <span className="text-tinte-2">
                  {new Date(x.erstellt_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {(x.nutzer as unknown as { name: string } | null)?.name ?? "–"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
