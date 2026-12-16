import type { SupabaseClient } from "@supabase/supabase-js";
import { NachladenSolange } from "./nachladen";

type Zeile = {
  id: string;
  richtung: "eingang" | "ausgang";
  typ: "text" | "sprache" | "bild";
  text: string | null;
  transkript: string | null;
  empfangen_am: string;
  medien: { speicher_pfad: string; art: string }[] | null;
};

/** Lädt die letzten Nachrichten eines Monteurs samt signierter Foto-Adressen. */
export async function chatLaden(db: SupabaseClient, betriebId: string, mitarbeiterId: string, anzahl = 60) {
  const [{ data }, { data: wartend }] = await Promise.all([
    db
      .from("nachrichten")
      .select("id, richtung, typ, text, transkript, empfangen_am, medien(speicher_pfad, art)")
      .eq("betrieb_id", betriebId)
      .eq("mitarbeiter_id", mitarbeiterId)
      .order("empfangen_am", { ascending: false })
      .limit(anzahl),
    db.from("verarbeitung_jobs").select("id, nachrichten!inner(mitarbeiter_id)").eq("betrieb_id", betriebId).eq("nachrichten.mitarbeiter_id", mitarbeiterId).in("status", ["offen", "laeuft"]).limit(1),
  ]);
  const verlauf = (data ?? []) as unknown as Zeile[];
  const fotoPfade = verlauf.flatMap((n) => (n.medien ?? []).filter((m) => m.art === "foto").map((m) => ({ id: n.id, pfad: m.speicher_pfad })));
  const fotos = new Map<string, string>();
  if (fotoPfade.length) {
    const { data: signiert } = await db.storage.from("medien").createSignedUrls(fotoPfade.map((f) => f.pfad), 600);
    signiert?.forEach((x, i) => x.signedUrl && fotos.set(fotoPfade[i].id, x.signedUrl));
  }
  return { verlauf, fotos, schreibt: Boolean(wartend?.length) };
}

/** Chatverlauf wie auf dem Handy: Monteur rechts, Assistent links. */
export function ChatVerlauf({
  verlauf,
  fotos,
  schreibt,
  linkZiel = "_blank",
  hoehe = "max-h-[60vh] min-h-64",
}: {
  verlauf: Zeile[];
  fotos: Map<string, string>;
  schreibt: boolean;
  linkZiel?: string;
  hoehe?: string;
}) {
  return (
    <ol aria-label="Chatverlauf" className={`flex flex-col-reverse gap-2 overflow-y-auto p-3 ${hoehe}`} aria-live="polite">
      <NachladenSolange aktiv={schreibt} />
      {schreibt ? <li className="self-start rounded-[3px] bg-white px-3 py-2 text-sm text-tinte-2">Assistent schreibt …</li> : null}
      {verlauf.length ? (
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
              <img src={fotos.get(n.id) ?? ""} alt="Foto vom Monteur" className="mb-1 max-h-48 rounded-[2px]" />
            )}
            <MitLinks text={n.text ?? n.transkript ?? (n.typ === "sprache" ? "(wird erkannt …)" : "")} ziel={linkZiel} />
            <span className="mt-1 block text-right font-mono text-[0.7rem] opacity-70">
              {zeitpunkt(n.empfangen_am)}
            </span>
          </li>
        ))
      ) : (
        <li className="m-auto text-center text-sm text-tinte-2">Noch keine Nachrichten.</li>
      )}
    </ol>
  );
}

/** Macht Links im Bot-Text anklickbar. */
function MitLinks({ text, ziel }: { text: string; ziel: string }) {
  const teile = text.split(/(https?:\/\/\S+)/g);
  return (
    <>
      {teile.map((t, i) =>
        /^https?:\/\//.test(t) ? (
          <a key={i} href={t} target={ziel} rel={ziel === "_blank" ? "noopener" : undefined} className="break-all text-durchschlag underline underline-offset-2">
            {t}
          </a>
        ) : (
          t
        ),
      )}
    </>
  );
}

/** Uhrzeit, bei älteren Nachrichten mit Datum davor (wie im Messenger). */
function zeitpunkt(iso: string): string {
  const d = new Date(iso);
  const tag = (x: Date) => x.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  const zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  if (tag(d) === tag(new Date())) return zeit;
  return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" })} ${zeit}`;
}
