import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { euro } from "@/lib/domain/geld";
import { LiveAktualisierung } from "@/components/live";
import { OhneFreigabe, ZusatzStempel } from "@/components/status";
import { KundenLinks } from "@/components/kundenlinks";
import { LinkKnopf } from "@/components/link-knopf";
import { ZUSATZARBEIT_STATUS_TEXT, type ZusatzarbeitStatus } from "@/lib/domain/zustaende";
import { freigabeLinkNeu, keineAntwortMarkieren } from "../../aktionen";

export const metadata: Metadata = { title: "Zusatzarbeit" };

const zeit = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" });

export default async function ZusatzSeite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const { data: za } = await db
    .from("zusatzarbeiten")
    .select("*, baustellen(bezeichnung, adresse, kunden(name)), mitarbeiter(name)")
    .eq("betrieb_id", s.betriebId)
    .eq("id", id)
    .maybeSingle();
  if (!za) notFound();
  const [{ data: freigaben }, { data: links }, { data: quelle }, { data: verlauf }] = await Promise.all([
    db.from("freigaben").select("*").eq("betrieb_id", s.betriebId).eq("zusatzarbeit_id", id).order("entschieden_am"),
    db.from("kundenlinks").select("id, zweck, bericht_version, gueltig_bis, widerrufen_am, zuletzt_geoeffnet_am, erstellt_am").eq("betrieb_id", s.betriebId).eq("zusatzarbeit_id", id).order("erstellt_am", { ascending: false }),
    za.quelle_nachricht_id
      ? db.from("nachrichten").select("text, transkript, empfangen_am").eq("betrieb_id", s.betriebId).eq("id", za.quelle_nachricht_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db.from("ereignisse").select("art, akteur, daten, zeitpunkt").eq("betrieb_id", s.betriebId).eq("objekt_id", id).order("zeitpunkt"),
  ]);
  const fotoIds = (za.foto_nachrichten as string[]) ?? [];
  const { data: medien } = fotoIds.length
    ? await db.from("medien").select("speicher_pfad").eq("betrieb_id", s.betriebId).eq("art", "foto").in("nachricht_id", fotoIds)
    : { data: [] };
  const { data: fotos } = medien?.length ? await db.storage.from("medien").createSignedUrls(medien.map((m) => m.speicher_pfad), 600) : { data: [] };
  const bs = za.baustellen as unknown as { bezeichnung: string; adresse: string | null; kunden: { name: string } };
  const status = za.status as ZusatzarbeitStatus;
  const stunden = za.geschaetzte_stunden === null ? null : Number(za.geschaetzte_stunden);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6">
      <LiveAktualisierung url={e.NEXT_PUBLIC_SUPABASE_URL} schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY} betriebId={s.betriebId} tabellen={["zusatzarbeiten", "freigaben", "kundenlinks"]} />
      <Link href="/zusatzarbeiten" className="text-sm text-tinte-2 underline underline-offset-4">
        ← Alle Zusatzarbeiten
      </Link>
      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <article className={`blatt self-start ${status === "beim_kunden" || status === "keine_antwort" ? "blatt-signal" : ""}`}>
          <header className="zeile flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="feldname">Zusatzarbeit · {bs.kunden.name}</p>
              <h1 className="text-2xl font-bold tracking-tight">{za.titel}</h1>
              <p className="text-tinte-2">{bs.bezeichnung}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <ZusatzStempel status={status} />
              {za.ohne_vorherige_freigabe && <OhneFreigabe />}
            </div>
          </header>
          <dl className="zeile grid grid-cols-1 sm:grid-cols-2">
            <Feld name="Grund" wert={za.grund ?? "–"} />
            <Feld name="Monteur" wert={(za.mitarbeiter as unknown as { name: string } | null)?.name ?? "–"} />
            <Feld name="Abrechnung" wert={`${za.abrechnungsart === "pauschal" ? "Pauschal" : "Nach Aufwand"}${za.stundensatz_cent !== null ? `, ${euro(za.stundensatz_cent)}/Std.` : ""}`} />
            <Feld name="Schätzung" wert={stunden !== null ? `ca. ${stunden.toLocaleString("de-DE")} Std.` : "–"} />
            {za.geschaetztes_material && <Feld name="Material" wert={za.geschaetztes_material} />}
            <Feld name="Gemeldet" wert={zeit(za.erstellt_am)} />
          </dl>
          {!!fotos?.length && (
            <div className="zeile p-4 sm:p-5">
              <p className="feldname mb-2">Fotos · Standortdaten entfernt</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {fotos.filter((f) => f.signedUrl).map((f, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={f.signedUrl!} alt={`Foto ${i + 1}`} className="aspect-[4/3] w-full border border-linie object-cover" />
                ))}
              </div>
            </div>
          )}
          <section className="zeile p-4 sm:p-5" aria-labelledby="entscheidung">
            <h2 id="entscheidung" className="feldname mb-2">
              Entscheidung des Kunden
            </h2>
            {freigaben?.length ? (
              <ul className="space-y-2">
                {freigaben.map((f) => (
                  <li key={f.id} className={`border-l-4 p-3 ${f.entscheidung === "freigegeben" ? "border-ok bg-ok-hell" : "border-fehler bg-fehler-hell"}`}>
                    <p className="font-semibold">
                      {f.entscheidung === "freigegeben" ? "Freigegeben" : "Abgelehnt"} {f.zeitpunkt_art === "vorher" ? "vor Beginn" : "nachträglich"}
                    </p>
                    <p className="text-sm">
                      {f.name}, {zeit(f.entschieden_am)}
                      {f.kommentar ? ` · „${f.kommentar}“` : ""}
                    </p>
                    <p className="zahl text-xs text-tinte-2">Prüfsumme des gezeigten Inhalts {f.inhalt_hash.slice(0, 16)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-tinte-2">{status === "entwurf"
                  ? "Der Monteur hat den Entwurf noch nicht bestätigt."
                  : za.ohne_vorherige_freigabe
                    ? "Noch keine Entscheidung. Über einen offenen Freigabe-Link kann der Kunde nachträglich freigeben; die Markierung bleibt."
                    : "Noch keine Entscheidung."}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              {status !== "entwurf" && (
                <a href={`/api/zusatzarbeiten/${id}/pdf`} className="knopf" download>
                  Freigabe als PDF
                </a>
              )}
              {(status === "beim_kunden" || status === "keine_antwort") && <LinkKnopf aktion={freigabeLinkNeu.bind(null, id)} text="Neuen Freigabe-Link an Monteur schicken" />}
              {status === "beim_kunden" && (
                <form action={keineAntwortMarkieren.bind(null, id)}>
                  <button className="knopf">Kunde antwortet nicht</button>
                </form>
              )}
            </div>
          </section>
          {za.bericht_id && (
            <p className="p-4 sm:p-5">
              <Link href={`/berichte/${za.bericht_id}`} className="knopf">
                Zum Regiebericht
              </Link>
            </p>
          )}
        </article>

        <aside className="space-y-6 lg:sticky lg:top-4 lg:self-start">
          <div className="blatt">
            <h2 className="zeile px-4 py-3 text-lg font-semibold">Originalnachricht</h2>
            {quelle ? (
              <div className="p-4">
                <p className="feldname mb-1">Monteur · {zeit(quelle.empfangen_am)}</p>
                <p className="whitespace-pre-wrap">{quelle.text ?? quelle.transkript}</p>
                {za.quelle_zitat && (
                  <p className="mt-2 text-sm text-tinte-2">
                    Erkannt aus: <mark className="quelle">{za.quelle_zitat}</mark>
                  </p>
                )}
              </div>
            ) : (
              <p className="p-4 text-sm text-tinte-2">Aus dem Regiebericht angelegt.</p>
            )}
          </div>
          <div className="blatt">
            <h2 className="zeile px-4 py-3 text-lg font-semibold">Kundenlinks</h2>
            <KundenLinks links={(links ?? []) as never} pfad={`/zusatzarbeiten/${id}`} beantwortet={!!freigaben?.length} />
          </div>
          <div className="blatt">
            <h2 className="zeile px-4 py-3 text-lg font-semibold">Verlauf</h2>
            <ol className="divide-y divide-linie text-sm">
              {(verlauf ?? []).map((v, i) => (
                <li key={i} className="px-4 py-2">
                  <span className="zahl text-xs text-tinte-2">{zeit(v.zeitpunkt)}</span> · {verlaufText(v.art, v.daten as Record<string, unknown>)} ·{" "}
                  <span className="text-tinte-2">{v.akteur.split(":")[0]}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </main>
  );
}

function verlaufText(art: string, d: Record<string, unknown>) {
  if (art === "status") return `${ZUSATZARBEIT_STATUS_TEXT[d.von as ZusatzarbeitStatus] ?? d.von} → ${ZUSATZARBEIT_STATUS_TEXT[d.nach as ZusatzarbeitStatus] ?? d.nach}`;
  if (art === "link") return "Freigabe-Link erstellt";
  if (art === "entscheidung") return `Kunde: ${d.entscheidung} (${d.zeitpunkt})`;
  if (art === "angelegt") return "Angelegt";
  return art;
}

function Feld({ name, wert }: { name: string; wert: string }) {
  return (
    <div className="border-b border-linie p-4 sm:px-5 sm:odd:border-r">
      <dt className="feldname">{name}</dt>
      <dd>{wert}</dd>
    </div>
  );
}
