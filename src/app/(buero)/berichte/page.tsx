import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { BerichtStempel } from "@/components/status";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsText } from "@/lib/domain/zeit";
import type { BerichtStatus } from "@/lib/domain/zustaende";

export const metadata: Metadata = { title: "Berichte" };

type Zeile = {
  id: string;
  art: "regie" | "tages";
  datum: string;
  status: BerichtStatus;
  version: number;
  taetigkeit: string | null;
  behinderung: string | null;
  baustelle_id: string;
  mitarbeiter_id: string | null;
  baustellen: { bezeichnung: string; kunden: { name: string } };
  mitarbeiter: { name: string } | null;
  stunden: { dauer_minuten: number; unsicher: boolean }[];
  material: { bezeichnung: string; unsicher: boolean }[];
};

const STATUS: { wert: string; text: string }[] = [
  { wert: "", text: "Alle" },
  { wert: "entwurf", text: "Entwurf (noch offen)" },
  { wert: "bestaetigt", text: "Bestätigt" },
  { wert: "unterschrieben", text: "Unterschrieben" },
  { wert: "geprueft", text: "Geprüft, abrechnungsbereit" },
  { wert: "uebergeben", text: "Übergeben" },
];

const normal = (t: string) => t.toLocaleLowerCase("de-DE").normalize("NFKD").replace(/\p{M}/gu, "");

type Filter = { q?: string; status?: string; art?: string; mitarbeiter?: string; baustelle?: string; von?: string; bis?: string };

export default async function Berichte({ searchParams }: { searchParams: Promise<Filter> }) {
  const f = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const datumOk = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const von = datumOk(f.von);
  const bis = datumOk(f.bis);

  let abfrage = db
    .from("berichte")
    .select(
      "id, art, datum, status, version, taetigkeit, behinderung, baustelle_id, mitarbeiter_id, baustellen(bezeichnung, kunden(name)), mitarbeiter(name), stunden(dauer_minuten, unsicher), material(bezeichnung, unsicher)",
    )
    .eq("betrieb_id", s.betriebId)
    .order("datum", { ascending: false })
    .order("aktualisiert_am", { ascending: false })
    .limit(500);
  if (STATUS.some((x) => x.wert && x.wert === f.status)) abfrage = abfrage.eq("status", f.status!);
  if (f.art === "regie" || f.art === "tages") abfrage = abfrage.eq("art", f.art);
  if (f.mitarbeiter && /^[0-9a-f-]{36}$/.test(f.mitarbeiter)) abfrage = abfrage.eq("mitarbeiter_id", f.mitarbeiter);
  if (f.baustelle && /^[0-9a-f-]{36}$/.test(f.baustelle)) abfrage = abfrage.eq("baustelle_id", f.baustelle);
  if (von) abfrage = abfrage.gte("datum", von);
  if (bis) abfrage = abfrage.lte("datum", bis);

  const [{ data }, { data: ma }, { data: bs }] = await Promise.all([
    abfrage,
    db.from("mitarbeiter").select("id, name").eq("betrieb_id", s.betriebId).order("name"),
    db.from("baustellen").select("id, bezeichnung, kunden(name)").eq("betrieb_id", s.betriebId).order("bezeichnung"),
  ]);
  let liste = (data ?? []) as unknown as Zeile[];
  // Freitextsuche über Arbeit, Behinderung, Kunde, Baustelle, Monteur und Material
  const q = (f.q ?? "").trim();
  if (q) {
    const woerter = normal(q).split(/\s+/);
    liste = liste.filter((b) => {
      const heu = normal(
        [b.taetigkeit, b.behinderung, b.baustellen.kunden.name, b.baustellen.bezeichnung, b.mitarbeiter?.name, ...b.material.map((m) => m.bezeichnung)].join(" "),
      );
      return woerter.every((w) => heu.includes(w));
    });
  }
  const filterAktiv = Object.values(f).some(Boolean);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="text-3xl font-bold tracking-tight">Berichte</h1>
      <p className="mt-1 text-tinte-2">Regie- und Tagesberichte. Zum Bearbeiten einen Bericht öffnen: Die Originalnachricht steht daneben.</p>

      <form className="blatt mt-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Berichte filtern">
        <label className="lg:col-span-2">
          <span className="feldname mb-1 block">Suche</span>
          <input name="q" defaultValue={q} className="eingabe" placeholder="z. B. Steckdose, Berger, Rohr" type="search" />
        </label>
        <Auswahl name="status" label="Status" wert={f.status} optionen={STATUS} />
        <Auswahl
          name="art"
          label="Art"
          wert={f.art}
          optionen={[
            { wert: "", text: "Alle" },
            { wert: "regie", text: "Regiebericht" },
            { wert: "tages", text: "Tagesbericht" },
          ]}
        />
        <Auswahl name="mitarbeiter" label="Monteur" wert={f.mitarbeiter} optionen={[{ wert: "", text: "Alle" }, ...(ma ?? []).map((m) => ({ wert: m.id, text: m.name }))]} />
        <Auswahl
          name="baustelle"
          label="Baustelle"
          wert={f.baustelle}
          optionen={[
            { wert: "", text: "Alle" },
            ...((bs ?? []) as unknown as { id: string; bezeichnung: string; kunden: { name: string } }[]).map((b) => ({ wert: b.id, text: `${b.kunden.name}, ${b.bezeichnung}` })),
          ]}
        />
        <label>
          <span className="feldname mb-1 block">Von</span>
          <input type="date" name="von" defaultValue={von} className="eingabe" />
        </label>
        <label>
          <span className="feldname mb-1 block">Bis</span>
          <input type="date" name="bis" defaultValue={bis} className="eingabe" />
        </label>
        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
          <button className="knopf knopf-haupt" type="submit">
            Filtern
          </button>
          {filterAktiv && (
            <Link href="/berichte" className="flex min-h-11 items-center">
              Filter zurücksetzen
            </Link>
          )}
          <span className="ml-auto self-center text-sm text-tinte-2">
            <span className="zahl">{liste.length}</span> Berichte
          </span>
        </div>
      </form>

      <section className="blatt mt-4" aria-label="Ergebnisse">
        {liste.length ? (
          <ul className="divide-y divide-linie">
            {liste.map((b) => {
              const min = b.stunden.reduce((a, x) => a + x.dauer_minuten, 0);
              const unsicher = b.stunden.some((x) => x.unsicher) || b.material.some((x) => x.unsicher);
              return (
                <li key={b.id}>
                  <Link href={`/berichte/${b.id}`} className="grid gap-1 px-4 py-3 no-underline hover:bg-durchschlag-hell md:grid-cols-[7rem_1fr_auto] md:items-center md:gap-4">
                    <span className="zahl text-sm text-tinte-2">{datumDeutsch(b.datum)}</span>
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {b.baustellen.kunden.name} · {b.baustellen.bezeichnung}
                      </p>
                      <p className="truncate text-sm text-tinte-2">
                        {b.art === "tages" ? "Tagesbericht" : "Regiebericht"} · {b.mitarbeiter?.name ?? "–"}
                        {b.taetigkeit ? ` · ${b.taetigkeit}` : ""}
                      </p>
                      {b.behinderung && <p className="truncate text-sm text-warnung">Behinderung: {b.behinderung}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      {unsicher && <span className="stempel text-warnung">Prüfen</span>}
                      <span className="zahl text-sm">{minutenAlsText(min)}</span>
                      <BerichtStempel status={b.status} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-4">
            <LeerZustand titel={filterAktiv ? "Nichts gefunden" : "Noch keine Berichte"} text={filterAktiv ? "Andere Suchbegriffe oder Filter versuchen." : "Berichte entstehen aus den Nachrichten der Monteure."} />
          </div>
        )}
      </section>
      {liste.length >= 500 && <p className="mt-2 text-sm text-tinte-2">Es werden höchstens 500 Berichte angezeigt. Bitte Zeitraum eingrenzen.</p>}
    </main>
  );
}

function Auswahl({ name, label, wert, optionen }: { name: string; label: string; wert?: string; optionen: { wert: string; text: string }[] }) {
  return (
    <label>
      <span className="feldname mb-1 block">{label}</span>
      <select name={name} defaultValue={wert ?? ""} className="eingabe">
        {optionen.map((o) => (
          <option key={o.wert} value={o.wert}>
            {o.text}
          </option>
        ))}
      </select>
    </label>
  );
}
