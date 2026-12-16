import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { BerichtStempel, OhneFreigabe, ZusatzStempel } from "@/components/status";
import { KundenLinks } from "@/components/kundenlinks";
import { LinkKnopf } from "@/components/link-knopf";
import { versionsUnterschiede } from "@/lib/domain/vergleich";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";
import type { ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { LeerZustand } from "@/components/leer";
import { datumDeutsch, minutenAlsDezimal, minutenAlsText, summeMinuten } from "@/lib/domain/zeit";
import type { BerichtStatus } from "@/lib/domain/zustaende";
import { berichtGeprueft, unterschriftLinkNeu } from "../../aktionen";

export const metadata: Metadata = { title: "Bericht" };

type Nachricht = {
  id: string;
  richtung: "eingang" | "ausgang";
  typ: string;
  text: string | null;
  transkript: string | null;
  empfangen_am: string;
  roh: { antwort_auf?: string } | null;
};

export default async function BerichtSeite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();

  const { data: bericht } = await db
    .from("berichte")
    .select("*, baustellen(bezeichnung, adresse, kunden(name, ansprechpartner)), mitarbeiter(name)")
    .eq("betrieb_id", s.betriebId)
    .eq("id", id)
    .maybeSingle();
  if (!bericht) notFound();

  const [{ data: stunden }, { data: material }, { data: verkn }, { data: versionen }] = await Promise.all([
    db.from("stunden").select("*").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("erstellt_am"),
    db.from("material").select("*").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("erstellt_am"),
    db.from("bericht_nachrichten").select("nachricht_id").eq("betrieb_id", s.betriebId).eq("bericht_id", id),
    db.from("bericht_versionen").select("version, hash, erstellt_von, grund, erstellt_am, inhalt").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("version", { ascending: false }),
  ]);
  const [{ data: zusatz }, { data: unterschriften }, { data: links }] = await Promise.all([
    db.from("zusatzarbeiten").select("id, titel, status, ohne_vorherige_freigabe, foto_nachrichten, freigaben(entscheidung, name, zeitpunkt_art, entschieden_am)").eq("betrieb_id", s.betriebId).eq("bericht_id", id).limit(1).maybeSingle(),
    db.from("unterschriften").select("bericht_version, name, unterschrieben_am, version_hash").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("bericht_version", { ascending: false }),
    db.from("kundenlinks").select("id, zweck, bericht_version, gueltig_bis, widerrufen_am, zuletzt_geoeffnet_am, erstellt_am").eq("betrieb_id", s.betriebId).eq("bericht_id", id).order("erstellt_am", { ascending: false }),
  ]);
  const za = zusatz as unknown as {
    id: string;
    titel: string;
    status: ZusatzarbeitStatus;
    ohne_vorherige_freigabe: boolean;
    foto_nachrichten: string[];
    freigaben: { entscheidung: string; name: string; zeitpunkt_art: string; entschieden_am: string }[];
  } | null;
  const unterschriebeneVersionen = (unterschriften ?? []).map((u) => u.bericht_version as number);
  const aktuelleUnterschrift = (unterschriften ?? []).find((u) => u.bericht_version === bericht.version);
  const ids = (verkn ?? []).map((v) => v.nachricht_id as string);
  const fotoIds = [...ids, ...(((zusatz as { foto_nachrichten?: string[] } | null)?.foto_nachrichten) ?? [])];
  const { data: fotoMedien } = await db
    .from("medien")
    .select("speicher_pfad")
    .eq("betrieb_id", s.betriebId)
    .eq("art", "foto")
    .in("nachricht_id", fotoIds.length ? fotoIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data: fotoUrls } = fotoMedien?.length
    ? await db.storage.from("medien").createSignedUrls(fotoMedien.map((m) => m.speicher_pfad), 600)
    : { data: [] };
  const { data: eingehend } = await db
    .from("nachrichten")
    .select("id, richtung, typ, text, transkript, empfangen_am, roh")
    .eq("betrieb_id", s.betriebId)
    .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data: antworten } = await db
    .from("nachrichten")
    .select("id, richtung, typ, text, transkript, empfangen_am, roh")
    .eq("betrieb_id", s.betriebId)
    .eq("richtung", "ausgang")
    .in("roh->>antwort_auf", ids.length ? ids : ["-"]);
  const verlauf = ([...(eingehend ?? []), ...(antworten ?? [])] as Nachricht[]).sort((a, b) =>
    a.empfangen_am.localeCompare(b.empfangen_am),
  );

  const bs = bericht.baustellen as unknown as { bezeichnung: string; adresse: string | null; kunden: { name: string; ansprechpartner: string | null } };
  const status = bericht.status as BerichtStatus;
  const st = (stunden ?? []) as { id: string; mitarbeiter_name: string | null; von: string | null; bis: string | null; pause_minuten: number | null; dauer_minuten: number; quelle_nachricht_id: string | null; quelle_zitat: string | null; unsicher: boolean }[];
  const ma = (material ?? []) as { id: string; bezeichnung: string; menge: number | null; einheit: string | null; quelle_nachricht_id: string | null; quelle_zitat: string | null; unsicher: boolean }[];

  // Fundstellen je Nachricht sammeln: jede Angabe zeigt auf ihr Zitat.
  const fundstellen = new Map<string, { zitat: string; ref: string }[]>();
  const merke = (nachrichtId: string | null, zitat: string | null, ref: string) => {
    if (!nachrichtId || !zitat) return;
    fundstellen.set(nachrichtId, [...(fundstellen.get(nachrichtId) ?? []), { zitat, ref }]);
  };
  merke(bericht.taetigkeit_quelle_id, bericht.taetigkeit_zitat, "taetigkeit");
  st.forEach((x) => merke(x.quelle_nachricht_id, x.quelle_zitat, `stunden-${x.id}`));
  ma.forEach((x) => merke(x.quelle_nachricht_id, x.quelle_zitat, `material-${x.id}`));

  const pruefbar = status === "bestaetigt" || status === "unterschrieben";
  const summe = summeMinuten(st);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <LiveAktualisierung
        url={e.NEXT_PUBLIC_SUPABASE_URL}
        schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
        betriebId={s.betriebId}
        tabellen={["berichte", "stunden", "material", "nachrichten"]}
      />
      <Link href="/heute" className="text-sm text-tinte-2 underline underline-offset-4">
        ← Zurück zu Heute
      </Link>

      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Formblatt */}
        <article className="blatt self-start" aria-labelledby="titel">
          <header className="zeile flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="feldname">{bericht.art === "regie" ? "Regiebericht" : "Tagesbericht"} · Version {bericht.version || "–"}</p>
              <h1 id="titel" className="text-2xl font-bold tracking-tight">
                {bs.kunden.name}
              </h1>
              <p className="text-tinte-2">{bs.bezeichnung}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <BerichtStempel status={status} />
              {za?.ohne_vorherige_freigabe && <OhneFreigabe />}
            </div>
          </header>

          <dl className="zeile grid grid-cols-2 sm:grid-cols-4">
            <Feld name="Datum" wert={<span className="zahl">{datumDeutsch(bericht.datum)}</span>} />
            <Feld name="Monteur" wert={(bericht.mitarbeiter as unknown as { name: string } | null)?.name ?? "–"} />
            <Feld name="Adresse" wert={bs.adresse ?? "–"} breit />
          </dl>

          <section className="zeile p-4 sm:p-5">
            <h2 className="feldname mb-1">Ausgeführte Arbeit</h2>
            {bericht.taetigkeit ? (
              <p className="text-lg">
                {bericht.taetigkeit} {bericht.taetigkeit_quelle_id ? <QuelleLink refId="taetigkeit" /> : <ImBuero />}
              </p>
            ) : (
              <p className="text-tinte-3">Noch nicht angegeben</p>
            )}
            {bericht.behinderung && (
              <p className="mt-3 border-l-4 border-warnung bg-warnung-hell p-3 text-sm">
                <strong>Behinderung:</strong> {bericht.behinderung}
              </p>
            )}
            {bericht.art === "regie" && (
              <div className={`mt-3 border-l-4 p-3 text-sm ${za && !za.ohne_vorherige_freigabe ? "border-ok bg-ok-hell" : "border-signal bg-signal-hell"}`}>
                {za ? (
                  <>
                    <p className="flex flex-wrap items-center gap-2">
                      <strong>Zusatzarbeit:</strong>
                      <Link href={`/zusatzarbeiten/${za.id}`} className="underline underline-offset-2">
                        {za.titel}
                      </Link>
                      <ZusatzStempel status={za.status} />
                    </p>
                    {za.freigaben.length ? (
                      za.freigaben.map((f, i) => (
                        <p key={i}>
                          {f.entscheidung === "freigegeben" ? "Freigegeben" : "Abgelehnt"} {f.zeitpunkt_art === "vorher" ? "vor Beginn" : "nachträglich"} von {f.name},{" "}
                          {new Date(f.entschieden_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" })}
                        </p>
                      ))
                    ) : (
                      <p>Keine Freigabe des Kunden vor Beginn.</p>
                    )}
                  </>
                ) : (
                  <p>Noch keine Zusatzarbeit zugeordnet. Bei Bestätigung wird sie als „ohne vorherige Freigabe“ angelegt.</p>
                )}
              </div>
            )}
          </section>

          {!!fotoUrls?.length && (
            <section className="zeile p-4 sm:p-5">
              <h2 className="feldname mb-2">Fotos ({fotoUrls.length}) · Standortdaten entfernt</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {fotoUrls.filter((f) => f.signedUrl).map((f, i) => (
                  <a key={i} href={f.signedUrl!} target="_blank" rel="noopener">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.signedUrl!} alt={`Foto ${i + 1}`} className="aspect-[4/3] w-full border border-linie object-cover" />
                  </a>
                ))}
              </div>
            </section>
          )}

          <section className="zeile">
            <h2 className="feldname px-4 pt-4 sm:px-5">Arbeitszeit</h2>
            {st.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="feldname">
                    <tr className="zeile">
                      <th className="px-4 py-2 font-normal sm:px-5">Person</th>
                      <th className="px-2 py-2 font-normal">Von–Bis</th>
                      <th className="px-2 py-2 font-normal">Pause</th>
                      <th className="px-4 py-2 text-right font-normal sm:px-5">Stunden</th>
                    </tr>
                  </thead>
                  <tbody>
                    {st.map((x) => (
                      <tr key={x.id} id={`wert-stunden-${x.id}`} className="zeile last:border-0">
                        <td className="px-4 py-3 sm:px-5">
                          {x.mitarbeiter_name} {x.quelle_nachricht_id ? <QuelleLink refId={`stunden-${x.id}`} /> : <ImBuero />}
                          {x.unsicher && <Unsicher />}
                        </td>
                        <td className="zahl whitespace-nowrap px-2 py-3">{x.von && x.bis ? `${x.von.slice(0, 5)}–${x.bis.slice(0, 5)}` : "–"}</td>
                        <td className="zahl px-2 py-3">{x.pause_minuten ? `${x.pause_minuten} Min.` : "–"}</td>
                        <td className="zahl px-4 py-3 text-right sm:px-5">{minutenAlsDezimal(x.dauer_minuten)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-tinte">
                      <td colSpan={3} className="px-4 py-3 font-semibold sm:px-5">
                        Summe <span className="text-sm font-normal text-tinte-2">({minutenAlsText(summe)})</span>
                      </td>
                      <td className="zahl px-4 py-3 text-right font-semibold sm:px-5">{minutenAlsDezimal(summe)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="px-4 pb-4 pt-1 text-tinte-3 sm:px-5">Noch keine Zeiten</p>
            )}
          </section>

          <section className="zeile">
            <h2 className="feldname px-4 pt-4 sm:px-5">Material</h2>
            {ma.length ? (
              <table className="w-full text-left">
                <thead className="feldname">
                  <tr className="zeile">
                    <th className="px-4 py-2 font-normal sm:px-5">Bezeichnung</th>
                    <th className="px-4 py-2 text-right font-normal sm:px-5">Menge</th>
                  </tr>
                </thead>
                <tbody>
                  {ma.map((x) => (
                    <tr key={x.id} id={`wert-material-${x.id}`} className="zeile last:border-0">
                      <td className="px-4 py-3 sm:px-5">
                        {x.bezeichnung} {x.quelle_nachricht_id ? <QuelleLink refId={`material-${x.id}`} /> : <ImBuero />}
                        {x.unsicher && <Unsicher />}
                      </td>
                      <td className="zahl px-4 py-3 text-right sm:px-5">
                        {x.menge === null ? "?" : Number(x.menge).toLocaleString("de-DE")} {x.einheit ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-4 pb-4 pt-1 text-tinte-3 sm:px-5">{bericht.material_keins ? "Kein Material verbaut (laut Monteur)" : "Noch nicht angegeben"}</p>
            )}
          </section>

          <footer className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
            {pruefbar && (
              <form action={berichtGeprueft.bind(null, bericht.id)}>
                <button className="knopf knopf-signal" type="submit">
                  {bericht.art === "regie" && status === "bestaetigt" ? "Ohne Unterschrift prüfen" : "Geprüft – zur Abrechnung freigeben"}
                </button>
              </form>
            )}
            {status !== "entwurf" && status !== "uebergeben" && (
              <Link className="knopf" href={`/berichte/${bericht.id}/bearbeiten`}>
                Bearbeiten
              </Link>
            )}
            {bericht.version > 0 ? (
              <a className="knopf" href={`/api/berichte/${bericht.id}/pdf`} target="_blank" rel="noopener">
                PDF ansehen
              </a>
            ) : (
              <p className="text-sm text-tinte-2">PDF gibt es, sobald der Monteur den Bericht bestätigt hat.</p>
            )}
          </footer>
        </article>

        {/* Originalnachrichten */}
        <aside aria-labelledby="original" className="lg:sticky lg:top-4 lg:self-start">
          <div className="blatt">
            <h2 id="original" className="zeile px-4 py-3 text-lg font-semibold">
              Originalnachrichten
            </h2>
            {verlauf.length ? (
              <ol className="space-y-3 p-4">
                {verlauf.map((n) => (
                  <li key={n.id} id={`n-${n.id}`}>
                    <NachrichtKarte n={n} fundstellen={fundstellen.get(n.id) ?? []} />
                  </li>
                ))}
              </ol>
            ) : (
              <div className="p-4">
                <LeerZustand titel="Keine Nachrichten" text="Diesem Bericht ist noch keine Nachricht zugeordnet." />
              </div>
            )}
            <p className="border-t border-linie px-4 py-3 text-xs text-tinte-2">
              Originalnachrichten sind unveränderlich gespeichert. Gelb markiert: die Stellen, aus denen die Angaben im Bericht stammen.
            </p>
          </div>

          {bericht.art === "regie" && bericht.version > 0 && (
            <div className="blatt mt-6">
              <h2 className="zeile px-4 py-3 text-lg font-semibold">Unterschrift des Kunden</h2>
              <div className="zeile p-4 text-sm">
                {aktuelleUnterschrift ? (
                  <p>
                    <strong>{aktuelleUnterschrift.name}</strong> hat Version {bericht.version} unterschrieben,{" "}
                    {new Date(aktuelleUnterschrift.unterschrieben_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" })}.
                  </p>
                ) : (
                  <>
                    <p className="mb-3">
                      Version {bericht.version} ist noch nicht unterschrieben.
                      {unterschriebeneVersionen.length ? ` Unterschrieben war Version ${unterschriebeneVersionen[0]}; nach der Änderung braucht es eine neue Unterschrift.` : ""}
                    </p>
                    {status === "bestaetigt" && <LinkKnopf aktion={unterschriftLinkNeu.bind(null, bericht.id)} text="Neuen Link an Monteur schicken" />}
                  </>
                )}
              </div>
              <KundenLinks links={(links ?? []) as never} pfad={`/berichte/${bericht.id}`} erledigtVersionen={unterschriebeneVersionen} />
            </div>
          )}

          <div className="blatt mt-6">
            <h2 className="zeile px-4 py-3 text-lg font-semibold">Versionen</h2>
            {versionen?.length ? (
              <ol className="divide-y divide-linie">
                {versionen.map((v, i) => {
                  const vorher = versionen[i + 1];
                  const diff = vorher ? versionsUnterschiede(vorher.inhalt as BerichtInhalt, v.inhalt as BerichtInhalt) : [];
                  return (
                  <li key={v.version} className="px-4 py-3 text-sm">
                    <p className="font-semibold">
                      Version {v.version} <span className="font-normal text-tinte-2">· {v.grund} · {akteurText(v.erstellt_von)}</span>
                      {unterschriebeneVersionen.includes(v.version) && <span className="stempel ml-2 text-ok">unterschrieben</span>}
                    </p>
                    {diff.length > 0 && (
                      <ul className="mt-1 list-disc pl-5 text-tinte-2">
                        {diff.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    )}
                    <p className="zahl text-xs text-tinte-2">
                      {new Date(v.erstellt_am).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })} · Prüfsumme {v.hash.slice(0, 12)}…
                    </p>
                  </li>
                  );
                })}
              </ol>
            ) : (
              <p className="p-4 text-sm text-tinte-2">Noch keine bestätigte Version.</p>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

function Feld({ name, wert, breit }: { name: string; wert: React.ReactNode; breit?: boolean }) {
  return (
    <div className={`border-r border-linie p-4 last:border-r-0 sm:px-5 ${breit ? "col-span-2" : ""}`}>
      <dt className="feldname">{name}</dt>
      <dd className="mt-0.5">{wert}</dd>
    </div>
  );
}

function QuelleLink({ refId }: { refId: string }) {
  return (
    <a
      href={`#quelle-${refId}`}
      className="ml-1 align-middle font-mono text-xs text-durchschlag underline underline-offset-2"
      title="Zur Stelle in der Originalnachricht"
    >
      Quelle
    </a>
  );
}

function ImBuero() {
  return (
    <span className="stempel ml-1 align-middle text-durchschlag" title="Im Büro geändert, Grund steht in der Versionsliste">
      Büro
    </span>
  );
}

function akteurText(a: string) {
  if (a.startsWith("monteur:")) return "Monteur";
  if (a.startsWith("buero:")) return "Büro";
  return a;
}

function Unsicher() {
  return <span className="stempel ml-2 text-warnung">unsicher</span>;
}

function NachrichtKarte({ n, fundstellen }: { n: Nachricht; fundstellen: { zitat: string; ref: string }[] }) {
  const eingang = n.richtung === "eingang";
  const text = n.text ?? n.transkript ?? "";
  return (
    <div className={`border p-3 ${eingang ? "border-linie-stark bg-white" : "ml-6 border-linie bg-papier text-tinte-2"}`}>
      <p className="feldname mb-1">
        {eingang ? (n.typ === "sprache" ? "Sprachnachricht (Transkript)" : "Monteur") : "Bot"} ·{" "}
        {new Date(n.empfangen_am).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}
      </p>
      <p className="whitespace-pre-wrap break-words text-[0.95rem]">{markiere(text, fundstellen)}</p>
    </div>
  );
}

/** Setzt <mark> um jede Fundstelle (ohne Rücksicht auf Groß/Klein). */
function markiere(text: string, fundstellen: { zitat: string; ref: string }[]): React.ReactNode {
  type Bereich = { start: number; ende: number; ref: string; weitere: string[] };
  const bereiche: Bereich[] = [];
  const klein = text.toLowerCase();
  for (const f of fundstellen) {
    const z = f.zitat.trim().toLowerCase();
    const i = klein.indexOf(z);
    if (i < 0) continue; // Zitat mit abweichendem Leerraum: nicht exakt markierbar
    const ueberlappt = bereiche.find((b) => i < b.ende && i + z.length > b.start);
    if (ueberlappt) ueberlappt.weitere.push(f.ref);
    else bereiche.push({ start: i, ende: i + z.length, ref: f.ref, weitere: [] });
  }
  bereiche.sort((a, b) => a.start - b.start);
  const teile: React.ReactNode[] = [];
  let pos = 0;
  for (const b of bereiche) {
    teile.push(text.slice(pos, b.start));
    teile.push(
      <mark key={b.ref} id={`quelle-${b.ref}`} className="quelle">
        {b.weitere.map((w) => (
          <span key={w} id={`quelle-${w}`} />
        ))}
        {text.slice(b.start, b.ende)}
      </mark>,
    );
    pos = b.ende;
  }
  teile.push(text.slice(pos));
  return teile;
}
