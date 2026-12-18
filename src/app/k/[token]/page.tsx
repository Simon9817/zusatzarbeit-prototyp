import type { Metadata } from "next";
import { adminDb } from "@/lib/db/admin";
import { datumDeutsch, minutenAlsDezimal, minutenAlsText } from "@/lib/domain/zeit";
import { euro } from "@/lib/domain/geld";
import { linkAufloesen, linkGeoeffnet, type LinkZeile } from "@/lib/verarbeitung/kundenlink";
import { freigabeAnsicht, ladeZusatz } from "@/lib/verarbeitung/zusatz";
import { unterschriftAnsicht } from "@/lib/verarbeitung/unterschrift";
import { entscheiden, unterschreibenAktion } from "./aktionen";
import { FreigabeFormular } from "./freigabe-formular";
import { UnterschriftFormular } from "./unterschrift-formular";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ihr Auftrag", robots: { index: false, follow: false }, referrer: "no-referrer" };

const zeit = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "long", timeStyle: "short" });

/**
 * Kundenseite ohne Konto. Alles wird ausschließlich über den Link gefunden:
 * der Link bestimmt Betrieb und genau ein Dokument.
 */
export default async function KundenSeite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = adminDb();
  const l = await linkAufloesen(db, token);
  if (l.zustand === "unbekannt")
    return <Hinweis titel="Link nicht gefunden" text="Bitte prüfen Sie, ob der Link vollständig kopiert wurde. Sonst fragen Sie bitte beim Betrieb nach." />;
  const { data: betrieb } = await db.from("betriebe").select("name, telefon").eq("id", l.link.betrieb_id).single();
  const kontakt = betrieb?.telefon ? ` Telefon: ${betrieb.telefon}.` : "";
  if (l.zustand === "widerrufen")
    return (
      <Hinweis
        betrieb={betrieb?.name}
        titel="Dieser Link gilt nicht mehr"
        text={`Der Betrieb hat den Link zurückgezogen, oder es gibt inzwischen eine neuere Fassung. Bitte fragen Sie beim Betrieb nach.${kontakt}`}
      />
    );
  if (l.zustand === "abgelaufen")
    return <Hinweis betrieb={betrieb?.name} titel="Dieser Link ist abgelaufen" text={`Bitte fragen Sie beim Betrieb nach einem neuen Link.${kontakt}`} />;

  await linkGeoeffnet(db, l.link);
  return (
    <Rahmen betrieb={betrieb?.name ?? ""} unterzeile={l.link.zweck === "freigabe" ? "Freigabe einer Zusatzarbeit" : "Regiebericht zur Unterschrift"}>
      {l.link.zweck === "freigabe" ? <Freigabe token={token} link={l.link} /> : <Unterschrift token={token} link={l.link} />}
    </Rahmen>
  );
}

async function signierteFotos(pfade: string[]) {
  if (!pfade.length) return [];
  const { data } = await adminDb().storage.from("medien").createSignedUrls(pfade, 900);
  return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
}

async function Freigabe({ token, link }: { token: string; link: LinkZeile }) {
  const db = adminDb();
  const z = await ladeZusatz(db, link.betrieb_id, link.zusatzarbeit_id!);
  const a = await freigabeAnsicht(db, z);
  const { data: entscheidungen } = await db
    .from("freigaben")
    .select("entscheidung, name, zeitpunkt_art, entschieden_am")
    .eq("betrieb_id", z.betrieb_id)
    .eq("zusatzarbeit_id", z.id)
    .order("entschieden_am", { ascending: false });
  const { data: medien } = z.foto_nachrichten.length
    ? await db.from("medien").select("speicher_pfad").eq("betrieb_id", z.betrieb_id).eq("art", "foto").in("nachricht_id", z.foto_nachrichten)
    : { data: [] };
  const fotos = await signierteFotos((medien ?? []).map((m) => m.speicher_pfad));
  const vorher = ["beim_kunden", "keine_antwort"].includes(z.status);
  const nachtraeglich = z.ohne_vorherige_freigabe && a.bereits_ausgefuehrt && !entscheidungen?.some((e) => e.zeitpunkt_art === "nachtraeglich");
  const letzte = entscheidungen?.[0];

  return (
    <>
      {letzte && !nachtraeglich ? (
        <Ergebnis
          ok={letzte.entscheidung === "freigegeben"}
          titel={letzte.entscheidung === "freigegeben" ? "Vielen Dank, die Arbeit ist freigegeben" : "Sie haben die Arbeit abgelehnt"}
          text={`${letzte.name}, ${zeit(letzte.entschieden_am)}. ${
            letzte.entscheidung === "freigegeben" ? "Der Monteur wurde informiert und kann anfangen." : "Der Monteur wurde informiert und führt die Arbeit nicht aus."
          }`}
        >
          <a href={`/k/${token}/pdf`} className="knopf mt-3 inline-flex min-h-12" download>
            Bestätigung als PDF herunterladen
          </a>
        </Ergebnis>
      ) : (
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{nachtraeglich ? "Bitte um nachträgliche Freigabe" : "Bitte um Ihre Freigabe"}</h1>
          <p className="mt-2 text-lg text-tinte-2">
            {nachtraeglich
              ? "Diese Arbeit wurde bereits ausgeführt, ohne dass vorher Ihre Freigabe vorlag. Bitte entscheiden Sie, ob Sie sie nachträglich freigeben."
              : "Bei Ihrem Auftrag ist zusätzliche Arbeit nötig, die nicht im ursprünglichen Auftrag steht. Bitte entscheiden Sie, ob wir sie ausführen sollen."}
          </p>
        </div>
      )}

      <article className="blatt mt-5">
        <div className="zeile p-4">
          <p className="feldname">Zusätzliche Arbeit</p>
          <p className="text-xl font-semibold">{a.titel}</p>
          {a.grund && (
            <>
              <p className="feldname mt-3">Warum</p>
              <p>{a.grund}</p>
            </>
          )}
        </div>
        <dl className="zeile grid grid-cols-1 sm:grid-cols-2">
          <Zeile name="Baustelle" wert={`${a.baustelle}${a.adresse ? `, ${a.adresse}` : ""}`} />
          <Zeile name="Monteur" wert={a.monteur ?? "–"} />
          <Zeile name="Abrechnung" wert={a.abrechnungsart} />
          <Zeile name="Stundensatz" wert={a.stundensatz_cent !== null ? `${euro(a.stundensatz_cent)} pro Stunde` : "laut Vertrag"} />
          {a.geschaetzte_stunden !== null && (
            <Zeile
              name="Geschätzter Aufwand"
              wert={`ca. ${a.geschaetzte_stunden.toLocaleString("de-DE")} Std.${a.geschaetzte_kosten_cent !== null ? ` (ca. ${euro(a.geschaetzte_kosten_cent)} Arbeitszeit)` : ""}`}
            />
          )}
          {a.material && <Zeile name="Material" wert={a.material} />}
        </dl>
        {fotos.length > 0 && (
          <div className="zeile p-4">
            <p className="feldname mb-2">Fotos vom Monteur</p>
            <div className="grid grid-cols-2 gap-2">
              {fotos.map((f, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={f} alt={`Foto ${i + 1} vom Monteur`} className="aspect-[4/3] w-full border border-linie object-cover" />
              ))}
            </div>
          </div>
        )}
        <p className="p-4 text-sm text-tinte-2">
          Die Schätzung ist unverbindlich. Abgerechnet wird nach tatsächlichem Aufwand und verbrauchtem Material.
        </p>
      </article>

      {(vorher || nachtraeglich) && (
        <section className="mt-6" aria-label="Entscheidung">
          <FreigabeFormular aktion={entscheiden.bind(null, token)} nachtraeglich={nachtraeglich} />
        </section>
      )}
      {!vorher && !nachtraeglich && !letzte && (
        <Ergebnis ok={false} titel="Hierzu ist keine Entscheidung mehr möglich" text="Bitte wenden Sie sich bei Fragen an den Betrieb." />
      )}
      <Kleingedrucktes>
        Ihre Entscheidung wird mit Name und Uhrzeit gespeichert und an den Betrieb übermittelt. Der Text wurde mit Hilfe einer KI aus der Nachricht des
        Monteurs erstellt und vom Monteur bestätigt.
      </Kleingedrucktes>
    </>
  );
}

async function Unterschrift({ token, link }: { token: string; link: LinkZeile }) {
  const db = adminDb();
  const u = await unterschriftAnsicht(db, link);
  if (!u) return <Ergebnis ok={false} titel="Bericht nicht gefunden" text="Bitte fragen Sie beim Betrieb nach." />;
  const { data: b } = await db.from("berichte").select("status").eq("betrieb_id", link.betrieb_id).eq("id", link.bericht_id!).single();
  const i = u.inhalt;
  const fotos = await signierteFotos(i.fotos ?? []);
  const offen = !u.unterschrift && u.version === u.aktuelleVersion && b?.status === "bestaetigt";

  return (
    <>
      {u.unterschrift ? (
        <Ergebnis
          ok
          titel="Vielen Dank für Ihre Unterschrift"
          text={`Unterschrieben von ${u.unterschrift.name} am ${zeit(u.unterschrift.unterschrieben_am)}.`}
        >
          <a href={`/k/${token}/pdf`} className="knopf mt-3 inline-flex min-h-12" download>
            Kopie als PDF herunterladen
          </a>
        </Ergebnis>
      ) : (
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Bitte prüfen und unterschreiben</h1>
          <p className="mt-2 text-lg text-tinte-2">Der Monteur hat diese Arbeit für Sie erledigt. Bitte prüfen Sie die Angaben und unterschreiben Sie unten.</p>
        </div>
      )}
      {!offen && !u.unterschrift && (
        <div className="mt-4">
          <Ergebnis
            ok={false}
            titel="Diese Fassung kann nicht mehr unterschrieben werden"
            text="Der Bericht wurde inzwischen geändert oder abgeschlossen. Bitte fragen Sie beim Betrieb nach dem aktuellen Link."
          />
        </div>
      )}

      <article className="blatt mt-5">
        <div className="zeile p-4">
          <p className="feldname">Regiebericht · {datumDeutsch(i.datum)}</p>
          <p className="text-xl font-semibold">{i.baustelle}</p>
          <p className="text-tinte-2">
            {i.kunde}
            {i.adresse ? `, ${i.adresse}` : ""}
          </p>
        </div>
        <div className="zeile p-4">
          <p className="feldname">Ausgeführte Arbeit</p>
          <p className="text-lg">{i.taetigkeit ?? "–"}</p>
          {i.behinderung && <p className="mt-2 border-l-4 border-warnung bg-warnung-hell p-2 text-sm">Behinderung: {i.behinderung}</p>}
          {u.freigabe && (
            <p className={`mt-3 border-l-4 p-2 text-sm ${u.freigabe.ohne_vorherige_freigabe ? "border-signal bg-signal-hell" : "border-ok bg-ok-hell"}`}>
              {u.freigabe.ohne_vorherige_freigabe
                ? "Diese Arbeit wurde ohne vorherige Freigabe ausgeführt."
                : `Von Ihnen vor Beginn freigegeben${u.freigabe.entscheidungen[0] ? `: ${u.freigabe.entscheidungen[0].name}, ${zeit(u.freigabe.entscheidungen[0].entschieden_am)}` : ""}.`}
            </p>
          )}
        </div>
        <div className="zeile p-4">
          <p className="feldname mb-1">Arbeitszeit</p>
          <table className="w-full text-left">
            <tbody>
              {i.stunden.map((s, n) => (
                <tr key={n} className="border-b border-linie last:border-0">
                  <td className="py-2">{s.name}</td>
                  <td className="zahl py-2 whitespace-nowrap">{s.von && s.bis ? `${s.von}–${s.bis}` : ""}</td>
                  <td className="zahl py-2 text-right">{minutenAlsDezimal(s.dauer_minuten)} Std.</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 flex justify-between border-t-2 border-tinte pt-2 font-semibold">
            <span>Summe</span>
            <span className="zahl">{minutenAlsText(i.summe_minuten)}</span>
          </p>
        </div>
        <div className="zeile p-4">
          <p className="feldname mb-1">Material</p>
          {i.material.length ? (
            <ul className="divide-y divide-linie">
              {i.material.map((m, n) => (
                <li key={n} className="flex justify-between gap-3 py-2">
                  <span>{m.bezeichnung}</span>
                  <span className="zahl whitespace-nowrap">
                    {m.menge === null ? "?" : m.menge.toLocaleString("de-DE")} {m.einheit ?? ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{i.material_keins ? "Kein Material" : "–"}</p>
          )}
        </div>
        {fotos.length > 0 && (
          <div className="zeile p-4">
            <p className="feldname mb-2">Fotos</p>
            <div className="grid grid-cols-2 gap-2">
              {fotos.map((f, n) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={n} src={f} alt={`Foto ${n + 1}`} className="aspect-[4/3] w-full border border-linie object-cover" />
              ))}
            </div>
          </div>
        )}
        <p className="zahl p-4 text-xs text-tinte-2">
          Version {u.version} · Prüfsumme {u.hash.slice(0, 16)}
        </p>
      </article>

      {offen && (
        <section className="mt-6" aria-label="Unterschrift">
          <UnterschriftFormular aktion={unterschreibenAktion.bind(null, token)} />
        </section>
      )}
      <Kleingedrucktes>
        Ihre Unterschrift gilt genau für diese Fassung des Berichts. Wird der Bericht später geändert, entsteht eine neue Fassung, die neu
        unterschrieben werden muss. Der Bericht wurde mit Hilfe einer KI aus den Nachrichten des Monteurs erstellt und vom Monteur bestätigt.
      </Kleingedrucktes>
    </>
  );
}

function Rahmen({ betrieb, unterzeile, children }: { betrieb: string; unterzeile: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b-4 border-tinte bg-blatt">
        <div className="mx-auto max-w-xl px-4 py-3">
          <p className="text-lg font-bold">{betrieb}</p>
          <p className="feldname">{unterzeile}</p>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-6">{children}</main>
    </div>
  );
}

function Hinweis({ titel, text, betrieb }: { titel: string; text: string; betrieb?: string }) {
  return (
    <Rahmen betrieb={betrieb ?? "Kundenlink"} unterzeile="Hinweis">
      <Ergebnis ok={false} titel={titel} text={text} />
    </Rahmen>
  );
}

function Ergebnis({ ok, titel, text, children }: { ok: boolean; titel: string; text: string; children?: React.ReactNode }) {
  return (
    <div role="status" className={`blatt p-4 ${ok ? "border-t-ok" : "border-t-tinte-2"}`}>
      <h1 className="text-xl font-bold">{titel}</h1>
      <p className="mt-1">{text}</p>
      {children}
    </div>
  );
}

function Zeile({ name, wert }: { name: string; wert: string }) {
  return (
    <div className="border-b border-linie p-4 sm:odd:border-r">
      <dt className="feldname">{name}</dt>
      <dd>{wert}</dd>
    </div>
  );
}

function Kleingedrucktes({ children }: { children: React.ReactNode }) {
  return <p className="mt-8 text-sm text-tinte-2">{children}</p>;
}
