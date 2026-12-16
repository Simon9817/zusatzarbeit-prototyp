import type { Metadata } from "next";
import Link from "next/link";
import { nutzerDb, sitzung } from "@/lib/db/server";
import { env } from "@/lib/env";
import { LiveAktualisierung } from "@/components/live";
import { LeerZustand } from "@/components/leer";
import { VORLAGEN } from "@/lib/demo/nachrichten";
import { Eingabe } from "./eingabe";

export const metadata: Metadata = { title: "Chat-Simulator" };

export default async function Simulator({ searchParams }: { searchParams: Promise<{ ma?: string }> }) {
  const { ma } = await searchParams;
  const s = await sitzung();
  const db = await nutzerDb();
  const e = env();
  const [{ data: mitarbeiter }, { data: betrieb }] = await Promise.all([
    db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", s.betriebId).eq("aktiv", true).order("name"),
    db.from("betriebe").select("gewerk").eq("id", s.betriebId).single(),
  ]);
  const aktiv = mitarbeiter?.find((m) => m.id === ma) ?? mitarbeiter?.[0];
  const { data: verlauf } = aktiv
    ? await db
        .from("nachrichten")
        .select("id, richtung, typ, text, transkript, empfangen_am, medien(speicher_pfad, art)")
        .eq("betrieb_id", s.betriebId)
        .eq("mitarbeiter_id", aktiv.id)
        .order("empfangen_am", { ascending: false })
        .limit(60)
    : { data: [] };
  const { data: wartend } = await db
    .from("verarbeitung_jobs")
    .select("id")
    .eq("betrieb_id", s.betriebId)
    .in("status", ["offen", "laeuft"])
    .limit(1);
  const fotoPfade = (verlauf ?? []).flatMap((n) =>
    ((n.medien ?? []) as { speicher_pfad: string; art: string }[]).filter((m) => m.art === "foto").map((m) => ({ id: n.id, pfad: m.speicher_pfad })),
  );
  const fotoUrls = new Map<string, string>();
  if (fotoPfade.length) {
    const { data: signiert } = await db.storage.from("medien").createSignedUrls(fotoPfade.map((f) => f.pfad), 600);
    signiert?.forEach((x, i) => x.signedUrl && fotoUrls.set(fotoPfade[i].id, x.signedUrl));
  }
  const vorlagen = VORLAGEN[betrieb?.gewerk === "shk" ? "shk" : "elektro"];

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <LiveAktualisierung
        url={e.NEXT_PUBLIC_SUPABASE_URL}
        schluessel={e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
        betriebId={s.betriebId}
        tabellen={["nachrichten", "verarbeitung_jobs"]}
      />
      <p className="feldname">Testumgebung · ersetzt das Handy des Monteurs</p>
      <h1 className="text-3xl font-bold tracking-tight">Chat-Simulator</h1>
      <p className="mt-1 text-tinte-2">
        Nachrichten laufen durch dieselbe Verarbeitung wie später WhatsApp. Die Büro-Ansicht aktualisiert sich live.
      </p>

      {!mitarbeiter?.length ? (
        <div className="mt-6">
          <LeerZustand titel="Keine Mitarbeiter" text="Lege in den Einstellungen Mitarbeiter mit Handynummer an." />
        </div>
      ) : (
        <>
          <nav aria-label="Monteur wählen" className="mt-5 flex flex-wrap gap-2">
            {mitarbeiter.map((m) => (
              <Link
                key={m.id}
                href={`/simulator?ma=${m.id}`}
                aria-current={m.id === aktiv?.id ? "true" : undefined}
                className={`knopf min-h-11 text-sm ${m.id === aktiv?.id ? "knopf-haupt" : ""}`}
              >
                {m.name}
              </Link>
            ))}
          </nav>

          <section aria-label="Chatverlauf" className="mt-4 rounded-[3px] border-2 border-tinte bg-[#e9e5da]">
            <div className="flex items-center justify-between border-b-2 border-tinte bg-tinte px-4 py-2 text-blatt">
              <span className="font-semibold">Betriebs-Assistent</span>
              <span className="zahl text-xs opacity-80">{aktiv?.telefon}</span>
            </div>
            <ol className="flex max-h-[60vh] min-h-64 flex-col-reverse gap-2 overflow-y-auto p-3" aria-live="polite">
              {wartend?.length ? (
                <li className="self-start rounded-[3px] bg-white px-3 py-2 text-sm text-tinte-2">Assistent schreibt …</li>
              ) : null}
              {verlauf?.length ? (
                verlauf.map((n) => (
                  <li
                    key={n.id}
                    className={`max-w-[85%] whitespace-pre-wrap break-words rounded-[3px] px-3 py-2 text-[0.95rem] shadow-sm ${
                      n.richtung === "eingang" ? "self-end bg-durchschlag text-white" : "self-start bg-white"
                    }`}
                  >
                    {n.typ === "sprache" && <span className="mb-1 block font-mono text-xs opacity-80">Sprachnachricht · Transkript:</span>}
                    {n.typ === "bild" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={fotoUrls.get(n.id) ?? ""} alt="Foto vom Monteur" className="mb-1 max-h-48 rounded-[2px]" />
                    )}
                    <MitLinks text={n.text ?? n.transkript ?? (n.typ === "sprache" ? "(wird erkannt …)" : "")} />
                    <span className="mt-1 block text-right font-mono text-[0.7rem] opacity-70">
                      {new Date(n.empfangen_am).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}
                    </span>
                  </li>
                ))
              ) : (
                <li className="m-auto text-center text-sm text-tinte-2">Noch keine Nachrichten. Schreib unten los oder nimm eine Vorlage.</li>
              )}
            </ol>
            {aktiv && <Eingabe mitarbeiterId={aktiv.id} vorlagen={vorlagen} />}
          </section>
        </>
      )}
    </main>
  );
}

/** Macht Links im Bot-Text anklickbar (öffnet die Kundenseite in neuem Tab). */
function MitLinks({ text }: { text: string }) {
  const teile = text.split(/(https?:\/\/\S+)/g);
  return (
    <>
      {teile.map((t, i) =>
        /^https?:\/\//.test(t) ? (
          <a key={i} href={t} target="_blank" rel="noopener" className="break-all text-durchschlag underline underline-offset-2">
            {t}
          </a>
        ) : (
          t
        ),
      )}
    </>
  );
}
