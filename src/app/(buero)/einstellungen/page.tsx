import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { AktionFormular, Feld } from "@/components/aktion-formular";
import { centZuEingabe } from "@/lib/domain/geld-eingabe";
import {
  aufbewahrungSpeichern,
  fristSpeichern,
  firmaSpeichern,
  logoEntfernen,
  logoHochladen,
  materialEntfernen,
  materialSpeichern,
  mitarbeiterSpeichern,
  pflichtfelderSpeichern,
} from "./aktionen";

export const metadata: Metadata = { title: "Einstellungen" };

type Mitarbeiter = { id: string; name: string; telefon: string; personalnummer: string | null; stundensatz_cent: number | null; aktiv: boolean };
type Material = { id: string; bezeichnung: string; einheit: string; preis_cent: number | null; artikelnummer: string | null };

const ABSCHNITTE = [
  { id: "firma", text: "Firma" },
  { id: "mitarbeiter", text: "Mitarbeiter" },
  { id: "material", text: "Material" },
  { id: "pflichtfelder", text: "Pflichtfelder" },
  { id: "daten", text: "Aufbewahrung und Löschen" },
];

export default async function Einstellungen() {
  const s = await sitzung();
  const db = await nutzerDb();
  const [{ data: b }, { data: ma }, { data: mat }, { data: kunden }] = await Promise.all([
    db.from("betriebe").select("name, anschrift, telefon, email, stundensatz_cent, logo_pfad, pflichtfelder, aufbewahrung_tage, freigabe_frist_stunden").eq("id", s.betriebId).single(),
    db.from("mitarbeiter").select("id, name, telefon, personalnummer, stundensatz_cent, aktiv").eq("betrieb_id", s.betriebId).order("aktiv", { ascending: false }).order("name"),
    db.from("materialliste").select("id, bezeichnung, einheit, preis_cent, artikelnummer").eq("betrieb_id", s.betriebId).order("bezeichnung"),
    db.from("kunden").select("id, name, baustellen(id)").eq("betrieb_id", s.betriebId).order("name"),
  ]);
  if (!b) return null;
  const logoUrl = b.logo_pfad ? (await db.storage.from("medien").createSignedUrl(b.logo_pfad, 600)).data?.signedUrl : null;
  const pf = b.pflichtfelder as { taetigkeit: boolean; stunden: boolean; material_abfragen: boolean };
  const mitarbeiter = (ma ?? []) as Mitarbeiter[];
  const material = (mat ?? []) as Material[];

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-3xl font-bold tracking-tight">Einstellungen</h1>
      <nav aria-label="Abschnitte" className="mt-4 flex gap-1 overflow-x-auto border-b border-linie">
        {ABSCHNITTE.map((a) => (
          <a key={a.id} href={`#${a.id}`} className="flex min-h-11 shrink-0 items-center px-3 text-tinte-2 no-underline hover:text-tinte">
            {a.text}
          </a>
        ))}
      </nav>

      <Abschnitt id="firma" titel="Firma" text="Erscheint auf Freigaben, Berichten und dem Rechnungsentwurf.">
        <AktionFormular aktion={firmaSpeichern} knopf="Speichern" knopfKlasse="knopf knopf-haupt">
          <div className="grid gap-4 sm:grid-cols-2">
            <Feld label="Firmenname">
              <input name="name" defaultValue={b.name} className="eingabe" required />
            </Feld>
            <Feld label="Standard-Stundensatz netto (€)" hinweis="Gilt, wenn beim Mitarbeiter kein eigener Satz steht.">
              <input name="stundensatz" defaultValue={centZuEingabe(b.stundensatz_cent)} inputMode="decimal" className="eingabe" />
            </Feld>
            <Feld label="Anschrift">
              <input name="anschrift" defaultValue={b.anschrift ?? ""} className="eingabe" />
            </Feld>
            <Feld label="Telefon">
              <input name="telefon" defaultValue={b.telefon ?? ""} className="eingabe" />
            </Feld>
            <Feld label="E-Mail">
              <input name="email" type="email" defaultValue={b.email ?? ""} className="eingabe" />
            </Feld>
          </div>
        </AktionFormular>
        <div className="mt-6 border-t border-linie pt-4">
          <p className="feldname mb-2">Logo</p>
          <div className="flex flex-wrap items-start gap-6">
            <div className="flex h-24 w-48 items-center justify-center border border-dashed border-linie-stark bg-white p-2">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="Aktuelles Logo" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-sm text-tinte-3">Kein Logo</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <AktionFormular aktion={logoHochladen} knopf="Logo hochladen" encType="multipart/form-data">
                <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-sm" required />
                <p className="mt-1 text-xs text-tinte-3">PNG oder JPG, bis 3 MB. Wird verkleinert.</p>
              </AktionFormular>
              {logoUrl && <AktionFormular aktion={logoEntfernen} knopf="Logo entfernen" knopfKlasse="mt-1 min-h-11 text-sm underline underline-offset-4" />}
            </div>
          </div>
        </div>
      </Abschnitt>

      <Abschnitt
        id="mitarbeiter"
        titel="Mitarbeiter"
        text="Die Handynummer ist die Kennung im Chat: Nur Nachrichten von diesen Nummern werden angenommen. Deaktivierte Mitarbeiter können nichts mehr melden, ihre Berichte bleiben."
      >
        <ul className="divide-y divide-linie border-y border-linie">
          {mitarbeiter.map((m) => (
            <li key={m.id} className="py-3">
              <details>
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{m.name}</span>
                  <span className="zahl text-sm text-tinte-2">{m.telefon}</span>
                  {m.personalnummer && <span className="text-sm text-tinte-2">Pers.-Nr. {m.personalnummer}</span>}
                  {!m.aktiv && <span className="stempel text-tinte-3">Deaktiviert</span>}
                  <span className="ml-auto text-sm underline underline-offset-4">Bearbeiten</span>
                </summary>
                <AktionFormular aktion={mitarbeiterSpeichern.bind(null, m.id)} knopf="Speichern" className="mt-3">
                  <MitarbeiterFelder m={m} />
                  <label className="mt-3 flex min-h-11 items-center gap-2">
                    <input type="checkbox" name="aktiv" defaultChecked={m.aktiv} className="size-5" /> Aktiv (darf Nachrichten schicken)
                  </label>
                </AktionFormular>
              </details>
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="knopf cursor-pointer list-none">+ Mitarbeiter hinzufügen</summary>
          <AktionFormular aktion={mitarbeiterSpeichern.bind(null, null)} knopf="Anlegen" knopfKlasse="knopf knopf-haupt" className="mt-3">
            <MitarbeiterFelder />
          </AktionFormular>
        </details>
      </Abschnitt>

      <Abschnitt
        id="material"
        titel="Materialliste"
        text="Hilft beim Erkennen der Materialnamen und liefert Preise und Artikelnummern für Export und Rechnungsentwurf. Preise netto je Einheit."
      >
        {material.length ? (
          <ul className="divide-y divide-linie border-y border-linie">
            {material.map((m) => (
              <li key={m.id} className="py-3">
                <details>
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{m.bezeichnung}</span>
                    <span className="zahl text-sm text-tinte-2">
                      {m.preis_cent !== null ? `${centZuEingabe(m.preis_cent)} € / ${m.einheit}` : `ohne Preis / ${m.einheit}`}
                    </span>
                    {m.artikelnummer && <span className="text-sm text-tinte-2">Art.-Nr. {m.artikelnummer}</span>}
                    <span className="ml-auto text-sm underline underline-offset-4">Bearbeiten</span>
                  </summary>
                  <AktionFormular aktion={materialSpeichern.bind(null, m.id)} knopf="Speichern" className="mt-3">
                    <MaterialFelder m={m} />
                  </AktionFormular>
                  <AktionFormular aktion={materialEntfernen.bind(null, m.id)} knopf="Aus der Liste entfernen" knopfKlasse="min-h-11 text-sm text-fehler underline underline-offset-4" />
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-tinte-2">Noch kein Material eingetragen.</p>
        )}
        <details className="mt-4">
          <summary className="knopf cursor-pointer list-none">+ Material hinzufügen</summary>
          <AktionFormular aktion={materialSpeichern.bind(null, null)} knopf="Anlegen" knopfKlasse="knopf knopf-haupt" className="mt-3">
            <MaterialFelder />
          </AktionFormular>
        </details>
      </Abschnitt>

      <Abschnitt id="pflichtfelder" titel="Pflichtfelder" text="Danach fragt der Bot nach, bevor ein Bericht gespeichert wird.">
        <AktionFormular aktion={pflichtfelderSpeichern} knopf="Speichern">
          <div className="space-y-1">
            <Haken name="taetigkeit" an={pf.taetigkeit} text="Ausgeführte Arbeit" />
            <Haken name="stunden" an={pf.stunden} text="Arbeitszeit" />
            <Haken name="material_abfragen" an={pf.material_abfragen} text="Material nachfragen (oder „kein Material“)" />
          </div>
        </AktionFormular>
      </Abschnitt>

      <Abschnitt
        id="frist"
        titel="Frist für Freigaben"
        text="Entscheidet der Kunde nicht innerhalb dieser Zeit, steht die Zusatzarbeit auf „Keine Antwort“. Der Monteur bekommt Bescheid, nicht anzufangen, und das Büro sieht sie unter „Heute“. Der Kunde kann danach trotzdem noch freigeben."
      >
        <AktionFormular aktion={fristSpeichern} knopf="Speichern">
          <Feld label="Frist (Stunden)" hinweis="0 schaltet die Frist aus. Geprüft wird jede Minute.">
            <input name="stunden" type="number" min={0} max={168} defaultValue={b.freigabe_frist_stunden} className="eingabe max-w-40" required />
          </Feld>
        </AktionFormular>
      </Abschnitt>

      <Abschnitt
        id="daten"
        titel="Aufbewahrung und Löschen"
        text="Berichte, Zusatzarbeiten, Nachrichten und Fotos, die älter als die Frist sind, werden automatisch gelöscht. Welche Frist für Ihren Betrieb gilt (z. B. Aufbewahrungspflichten für Abrechnungsunterlagen), klären Sie bitte mit Steuerberatung oder Anwalt."
      >
        <AktionFormular aktion={aufbewahrungSpeichern} knopf="Speichern und anwenden">
          <Feld label="Aufbewahren für (Tage)" hinweis="Zwischen 30 und 3650 Tagen. 730 Tage sind etwa 2 Jahre.">
            <input name="tage" type="number" min={30} max={3650} defaultValue={b.aufbewahrung_tage} className="eingabe max-w-40" required />
          </Feld>
        </AktionFormular>
        <div className="mt-6 border-t border-linie pt-4">
          <p className="font-semibold">Einzelne Kunden oder Baustellen löschen</p>
          <p className="mt-1 text-sm text-tinte-2">
            Das geht auf der Seite der jeweiligen Baustelle, ganz unten. Dort wird alles gelöscht, was dazu gehört: Berichte, Zusatzarbeiten, Freigaben, Unterschriften, Nachrichten und Fotos.
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {(kunden ?? []).map((k) => {
              const ersteBaustelle = (k.baustellen as { id: string }[])[0];
              return (
                <li key={k.id}>
                  {ersteBaustelle ? (
                    <Link href={`/baustellen/${ersteBaustelle.id}#loeschen`} className="inline-flex min-h-11 items-center border border-linie bg-white px-3 text-sm">
                      {k.name}
                    </Link>
                  ) : (
                    <span className="inline-flex min-h-11 items-center border border-linie px-3 text-sm text-tinte-3">{k.name} (ohne Baustelle)</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </Abschnitt>

      <Abschnitt id="ki" titel="Prüfungen" text="KI-Prüfung: 30 erfundene Testnachrichten, zählt Fehler und erfundene Werte. Sprachtest: echte Sprachnachrichten mit den Sprachdiensten vergleichen.">
        <div className="flex flex-wrap gap-3">
          <Link href="/ki-pruefung" className="knopf min-h-11 px-4">
            Zur KI-Prüfung
          </Link>
          <Link href="/sprachtest" className="knopf min-h-11 px-4">
            Zum Sprachtest
          </Link>
        </div>
      </Abschnitt>
    </main>
  );
}

function Abschnitt({ id, titel, text, children }: { id: string; titel: string; text?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="blatt mt-6 scroll-mt-4 p-4 sm:p-5" aria-labelledby={`${id}-titel`}>
      <h2 id={`${id}-titel`} className="text-xl font-bold">
        {titel}
      </h2>
      {text && <p className="mb-4 mt-1 max-w-3xl text-sm text-tinte-2">{text}</p>}
      {children}
    </section>
  );
}

function Haken({ name, an, text }: { name: string; an: boolean; text: string }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" name={name} defaultChecked={an} className="size-5" />
      {text}
    </label>
  );
}

function MitarbeiterFelder({ m }: { m?: Mitarbeiter }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Feld label="Name">
        <input name="name" defaultValue={m?.name ?? ""} className="eingabe" required />
      </Feld>
      <Feld label="Handynummer">
        <input name="telefon" defaultValue={m?.telefon ?? ""} inputMode="tel" className="eingabe" required placeholder="0151 23456789" />
      </Feld>
      <Feld label="Personalnummer" hinweis="Optional, für den Export.">
        <input name="personalnummer" defaultValue={m?.personalnummer ?? ""} className="eingabe" />
      </Feld>
      <Feld label="Stundensatz netto (€)" hinweis="Leer: Standard-Stundensatz der Firma.">
        <input name="stundensatz" defaultValue={centZuEingabe(m?.stundensatz_cent)} inputMode="decimal" className="eingabe" />
      </Feld>
    </div>
  );
}

function MaterialFelder({ m }: { m?: Material }) {
  return (
    <div className="grid gap-4 sm:grid-cols-4">
      <div className="sm:col-span-2">
        <Feld label="Bezeichnung">
          <input name="bezeichnung" defaultValue={m?.bezeichnung ?? ""} className="eingabe" required />
        </Feld>
      </div>
      <Feld label="Einheit">
        <input name="einheit" defaultValue={m?.einheit ?? ""} className="eingabe" required placeholder="m, Stück" />
      </Feld>
      <Feld label="Preis netto (€)">
        <input name="preis" defaultValue={centZuEingabe(m?.preis_cent)} inputMode="decimal" className="eingabe" />
      </Feld>
      <div className="sm:col-span-2">
        <Feld label="Artikelnummer" hinweis="Optional, für den Export.">
          <input name="artikelnummer" defaultValue={m?.artikelnummer ?? ""} className="eingabe" />
        </Feld>
      </div>
    </div>
  );
}
