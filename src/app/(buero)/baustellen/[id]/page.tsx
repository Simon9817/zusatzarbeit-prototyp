import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { AktionFormular, Feld } from "@/components/aktion-formular";
import { BerichtStempel, OhneFreigabe, ZusatzStempel } from "@/components/status";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsDezimal, minutenAlsText } from "@/lib/domain/zeit";
import type { BerichtStatus, ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { baustelleLoeschen, baustelleSpeichern, kundeLoeschen, kundeSpeichern } from "../aktionen";

export const metadata: Metadata = { title: "Baustelle" };

type Bericht = {
  id: string;
  art: "regie" | "tages";
  datum: string;
  status: BerichtStatus;
  version: number;
  taetigkeit: string | null;
  behinderung: string | null;
  erstellt_am: string;
  mitarbeiter: { name: string } | null;
  stunden: { dauer_minuten: number; mitarbeiter_name: string | null }[];
  material: { bezeichnung: string; menge: number | null; einheit: string | null }[];
};
type Zusatz = {
  id: string;
  titel: string;
  status: ZusatzarbeitStatus;
  ohne_vorherige_freigabe: boolean;
  erstellt_am: string;
  quelle_nachricht_id: string | null;
  foto_nachrichten: string[];
  mitarbeiter: { name: string } | null;
};
type Nachricht = {
  id: string;
  typ: "text" | "sprache" | "bild";
  text: string | null;
  transkript: string | null;
  empfangen_am: string;
  mitarbeiter: { name: string } | null;
  medien: { speicher_pfad: string; art: string }[];
};

type Eintrag =
  | { art: "nachricht"; zeit: string; n: Nachricht; foto: string | null }
  | { art: "bericht"; zeit: string; b: Bericht }
  | { art: "zusatz"; zeit: string; z: Zusatz };

const berlinTag = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const uhrzeit = (iso: string) => new Date(iso).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });

export default async function Baustelle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const s = await sitzung();
  const db = await nutzerDb();
  const { data: bs } = await db
    .from("baustellen")
    .select("id, bezeichnung, adresse, auftragsnummer, suchbegriffe, status, kunden(id, name, ansprechpartner, telefon, email, anschrift)")
    .eq("betrieb_id", s.betriebId)
    .eq("id", id)
    .maybeSingle();
  if (!bs) notFound();
  const kunde = bs.kunden as unknown as { id: string; name: string; ansprechpartner: string | null; telefon: string | null; email: string | null; anschrift: string | null };

  const [{ data: ber }, { data: zus }, { count: andereBaustellen }] = await Promise.all([
    db
      .from("berichte")
      .select("id, art, datum, status, version, taetigkeit, behinderung, erstellt_am, mitarbeiter(name), stunden(dauer_minuten, mitarbeiter_name), material(bezeichnung, menge, einheit)")
      .eq("betrieb_id", s.betriebId)
      .eq("baustelle_id", id)
      .order("datum", { ascending: false }),
    db
      .from("zusatzarbeiten")
      .select("id, titel, status, ohne_vorherige_freigabe, erstellt_am, quelle_nachricht_id, foto_nachrichten, mitarbeiter(name)")
      .eq("betrieb_id", s.betriebId)
      .eq("baustelle_id", id),
    db.from("baustellen").select("id", { count: "exact", head: true }).eq("betrieb_id", s.betriebId).eq("kunde_id", kunde.id),
  ]);
  const berichte = (ber ?? []) as unknown as Bericht[];
  const zusatz = (zus ?? []) as unknown as Zusatz[];

  // Originalnachrichten, die zu Berichten oder Zusatzarbeiten dieser Baustelle gehören
  const nIds = new Set<string>();
  if (berichte.length) {
    const { data } = await db.from("bericht_nachrichten").select("nachricht_id").eq("betrieb_id", s.betriebId).in("bericht_id", berichte.map((b) => b.id));
    for (const r of data ?? []) nIds.add(r.nachricht_id);
  }
  for (const zz of zusatz) {
    if (zz.quelle_nachricht_id) nIds.add(zz.quelle_nachricht_id);
    for (const f of zz.foto_nachrichten ?? []) nIds.add(f);
  }
  const { data: nach } = nIds.size
    ? await db
        .from("nachrichten")
        .select("id, typ, text, transkript, empfangen_am, mitarbeiter(name), medien(speicher_pfad, art)")
        .eq("betrieb_id", s.betriebId)
        .in("id", [...nIds])
    : { data: [] };
  const nachrichten = (nach ?? []) as unknown as Nachricht[];
  const fotoPfade = nachrichten.flatMap((n) => n.medien.filter((m) => m.art === "foto").map((m) => m.speicher_pfad)).slice(0, 60);
  const { data: signiert } = fotoPfade.length ? await db.storage.from("medien").createSignedUrls(fotoPfade, 600) : { data: [] };
  const urlVon = new Map((signiert ?? []).map((x) => [x.path, x.signedUrl]));

  const eintraege: Eintrag[] = [
    ...nachrichten.map((n) => {
      const foto = n.medien.find((m) => m.art === "foto");
      return { art: "nachricht" as const, zeit: n.empfangen_am, n, foto: foto ? (urlVon.get(foto.speicher_pfad) ?? null) : null };
    }),
    ...berichte.map((b) => ({ art: "bericht" as const, zeit: `${b.datum}T23:59:00`, b })),
    ...zusatz.map((zz) => ({ art: "zusatz" as const, zeit: zz.erstellt_am, z: zz })),
  ].sort((a, b) => (a.zeit < b.zeit ? 1 : -1));
  const tage = new Map<string, Eintrag[]>();
  for (const e of eintraege) {
    const tag = e.art === "bericht" ? e.b.datum : berlinTag(e.zeit);
    tage.set(tag, [...(tage.get(tag) ?? []), e]);
  }

  const minuten = berichte.flatMap((b) => b.stunden).reduce((a, x) => a + x.dauer_minuten, 0);
  const materialSumme = new Map<string, { menge: number; einheit: string }>();
  for (const m of berichte.flatMap((b) => b.material)) {
    const key = `${m.bezeichnung}|${m.einheit ?? ""}`;
    const alt = materialSumme.get(key);
    materialSumme.set(key, { menge: (alt?.menge ?? 0) + (m.menge ?? 0), einheit: m.einheit ?? "" });
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <Link href="/baustellen" className="text-sm text-tinte-2">
        ← Alle Baustellen
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="feldname">{kunde.name}</p>
          <h1 className="text-3xl font-bold tracking-tight">{bs.bezeichnung}</h1>
          <p className="mt-1 text-tinte-2">{[bs.adresse, bs.auftragsnummer && `Auftrag ${bs.auftragsnummer}`].filter(Boolean).join(" · ")}</p>
        </div>
        {bs.status === "abgeschlossen" && <span className="stempel text-tinte-3">Abgeschlossen</span>}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section aria-labelledby="verlauf" className="min-w-0">
          <h2 id="verlauf" className="text-xl font-bold">
            Verlauf
          </h2>
          {eintraege.length === 0 ? (
            <div className="mt-3">
              <LeerZustand titel="Noch nichts gemeldet" text="Sobald ein Monteur zu dieser Baustelle schreibt, erscheint es hier." />
            </div>
          ) : (
            <ol className="mt-3 space-y-6">
              {[...tage.entries()].map(([tag, liste]) => (
                <li key={tag}>
                  <h3 className="feldname sticky top-0 z-[1] bg-papier py-1">{datumDeutsch(tag)}</h3>
                  <ul className="mt-2 space-y-2 border-l-2 border-linie-stark pl-4">
                    {liste.map((e) => (
                      <li key={`${e.art}-${e.art === "nachricht" ? e.n.id : e.art === "bericht" ? e.b.id : e.z.id}`}>
                        <VerlaufEintrag e={e} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-6">
          <section className="blatt p-4" aria-label="Summen">
            <h2 className="font-bold">Summen</h2>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="feldname">Stunden</dt>
                <dd className="zahl text-lg whitespace-nowrap">{minutenAlsDezimal(minuten)} Std.</dd>
              </div>
              <div>
                <dt className="feldname">Berichte</dt>
                <dd className="zahl text-lg">{berichte.length}</dd>
              </div>
            </dl>
            {materialSumme.size > 0 && (
              <>
                <p className="feldname mt-3">Material</p>
                <ul className="mt-1 text-sm">
                  {[...materialSumme.entries()].map(([k, v]) => (
                    <li key={k} className="flex justify-between gap-2 border-b border-linie py-1">
                      <span>{k.split("|")[0]}</span>
                      <span className="zahl whitespace-nowrap">
                        {v.menge.toLocaleString("de-DE")} {v.einheit}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-sm">
              <Link href={`/stunden?baustelle=${bs.id}`}>Stunden dieser Baustelle je Woche</Link>
            </p>
          </section>

          <section className="blatt p-4" aria-label="Baustelle bearbeiten">
            <details>
              <summary className="min-h-11 cursor-pointer font-bold">Baustelle bearbeiten</summary>
              <AktionFormular aktion={baustelleSpeichern.bind(null, bs.id)} knopf="Speichern" className="mt-3">
                <div className="grid gap-3">
                  <Feld label="Bezeichnung">
                    <input name="bezeichnung" defaultValue={bs.bezeichnung} className="eingabe" required />
                  </Feld>
                  <Feld label="Adresse">
                    <input name="adresse" defaultValue={bs.adresse ?? ""} className="eingabe" />
                  </Feld>
                  <Feld label="Auftragsnummer">
                    <input name="auftragsnummer" defaultValue={bs.auftragsnummer ?? ""} className="eingabe" />
                  </Feld>
                  <Feld label="Suchbegriffe" hinweis="Kommagetrennt. Helfen dem Bot beim Zuordnen.">
                    <input name="suchbegriffe" defaultValue={(bs.suchbegriffe as string[]).join(", ")} className="eingabe" />
                  </Feld>
                  <Feld label="Status">
                    <select name="status" defaultValue={bs.status} className="eingabe">
                      <option value="aktiv">Aktiv</option>
                      <option value="abgeschlossen">Abgeschlossen</option>
                    </select>
                  </Feld>
                </div>
              </AktionFormular>
            </details>
            <details className="mt-2 border-t border-linie pt-2">
              <summary className="min-h-11 cursor-pointer font-bold">Kunde bearbeiten</summary>
              <AktionFormular aktion={kundeSpeichern.bind(null, kunde.id)} knopf="Speichern" className="mt-3">
                <div className="grid gap-3">
                  <Feld label="Name">
                    <input name="name" defaultValue={kunde.name} className="eingabe" required />
                  </Feld>
                  <Feld label="Ansprechpartner">
                    <input name="ansprechpartner" defaultValue={kunde.ansprechpartner ?? ""} className="eingabe" />
                  </Feld>
                  <Feld label="Telefon">
                    <input name="telefon" defaultValue={kunde.telefon ?? ""} className="eingabe" />
                  </Feld>
                  <Feld label="E-Mail">
                    <input name="email" type="email" defaultValue={kunde.email ?? ""} className="eingabe" />
                  </Feld>
                  <Feld label="Anschrift">
                    <input name="anschrift" defaultValue={kunde.anschrift ?? ""} className="eingabe" />
                  </Feld>
                </div>
              </AktionFormular>
            </details>
          </section>

          <section id="loeschen" className="blatt blatt-signal scroll-mt-4 p-4" aria-labelledby="loeschen-titel">
            <h2 id="loeschen-titel" className="font-bold text-fehler">
              Löschen
            </h2>
            <p className="mt-1 text-sm text-tinte-2">Endgültig. Berichte, Zusatzarbeiten, Freigaben, Unterschriften, Originalnachrichten und Fotos werden mit gelöscht.</p>
            <AktionFormular aktion={baustelleLoeschen.bind(null, bs.id)} knopf="Diese Baustelle löschen" knopfKlasse="knopf knopf-signal" className="mt-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="bestaetigt" className="mt-0.5 size-5 shrink-0" required />
                Ich habe verstanden, dass „{bs.bezeichnung}“ mit allen Daten endgültig gelöscht wird.
              </label>
            </AktionFormular>
            <AktionFormular aktion={kundeLoeschen.bind(null, kunde.id)} knopf={`Kunden mit allen ${andereBaustellen ?? 1} Baustellen löschen`} knopfKlasse="knopf mt-2 border-signal text-signal" className="mt-4 border-t border-linie pt-4">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="bestaetigt" className="mt-0.5 size-5 shrink-0" required />
                Ich habe verstanden, dass {kunde.name} mit allen Baustellen und Daten endgültig gelöscht wird.
              </label>
            </AktionFormular>
          </section>
        </aside>
      </div>
    </main>
  );
}

function VerlaufEintrag({ e }: { e: Eintrag }) {
  if (e.art === "nachricht") {
    const n = e.n;
    const inhalt = n.transkript ?? n.text;
    return (
      <div className="bg-blatt p-3 text-sm shadow-[0_1px_0_var(--color-linie)]">
        <p className="feldname">
          {uhrzeit(n.empfangen_am)} · {n.mitarbeiter?.name ?? "Unbekannt"} · {n.typ === "sprache" ? "Sprachnachricht" : n.typ === "bild" ? "Foto" : "Nachricht"}
        </p>
        {e.foto && (
          <a href={e.foto} target="_blank" rel="noopener" className="mt-2 block w-40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.foto} alt="Foto vom Monteur" className="aspect-[4/3] w-full border border-linie object-cover" />
          </a>
        )}
        {inhalt && <p className="mt-1 whitespace-pre-line">{inhalt}</p>}
      </div>
    );
  }
  if (e.art === "bericht") {
    const b = e.b;
    const min = b.stunden.reduce((a, x) => a + x.dauer_minuten, 0);
    return (
      <Link href={`/berichte/${b.id}`} className="blatt block p-3 text-sm no-underline hover:bg-durchschlag-hell">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{b.art === "tages" ? "Tagesbericht" : "Regiebericht"}</span>
          <BerichtStempel status={b.status} />
          <span className="text-tinte-2">{b.mitarbeiter?.name}</span>
          <span className="zahl ml-auto">{minutenAlsText(min)}</span>
        </div>
        {b.taetigkeit && <p className="mt-1">{b.taetigkeit}</p>}
        {b.behinderung && <p className="mt-1 border-l-4 border-warnung bg-warnung-hell px-2 py-1">Behinderung: {b.behinderung}</p>}
        {b.material.length > 0 && (
          <p className="mt-1 text-tinte-2">Material: {b.material.map((m) => `${m.menge?.toLocaleString("de-DE") ?? "?"} ${m.einheit ?? ""} ${m.bezeichnung}`.trim()).join(", ")}</p>
        )}
      </Link>
    );
  }
  const zz = e.z;
  return (
    <Link href={`/zusatzarbeiten/${zz.id}`} className="block border border-linie bg-blatt p-3 text-sm no-underline hover:bg-durchschlag-hell">
      <div className="flex flex-wrap items-center gap-2">
        <span className="feldname">{uhrzeit(zz.erstellt_am)} · Zusatzarbeit</span>
        <ZusatzStempel status={zz.status} />
        {zz.ohne_vorherige_freigabe && <OhneFreigabe />}
      </div>
      <p className="mt-1 font-semibold">{zz.titel}</p>
    </Link>
  );
}
