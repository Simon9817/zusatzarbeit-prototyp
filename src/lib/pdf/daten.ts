import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";
import { freigabeInfo } from "@/lib/verarbeitung/unterschrift";
import type { PdfDaten } from "./regiebericht";
import type { FreigabePdfDaten } from "./freigabe";

const zeit = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

async function laden(db: SupabaseClient, pfad: string): Promise<Buffer | null> {
  const { data } = await db.storage.from("medien").download(pfad);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

/**
 * Sammelt alles für das PDF einer unveränderlichen Berichtsversion.
 * `db` ist entweder der Nutzer-Client (RLS) oder der Server-Client mit festem betriebId-Filter.
 */
export async function pdfDatenLaden(db: SupabaseClient, betriebId: string, berichtId: string, version?: number): Promise<PdfDaten | null> {
  let q = db.from("bericht_versionen").select("version, hash, inhalt").eq("betrieb_id", betriebId).eq("bericht_id", berichtId);
  q = version ? q.eq("version", version) : q.order("version", { ascending: false }).limit(1);
  const { data: v } = await q.maybeSingle();
  if (!v) return null;
  const inhalt = v.inhalt as BerichtInhalt;
  const [{ data: betrieb }, { data: u }, freigabe] = await Promise.all([
    db.from("betriebe").select("anschrift, telefon, email, logo_pfad").eq("id", betriebId).single(),
    db
      .from("unterschriften")
      .select("name, unterschrieben_am, bild_pfad, version_hash")
      .eq("betrieb_id", betriebId)
      .eq("bericht_id", berichtId)
      .eq("bericht_version", v.version)
      .maybeSingle(),
    freigabeInfo(db, betriebId, berichtId),
  ]);
  const fotos = (await Promise.all((inhalt.fotos ?? []).slice(0, 8).map((p) => laden(db, p)))).filter((b): b is Buffer => b !== null);
  const bild = u?.bild_pfad ? await laden(db, u.bild_pfad) : null;
  const logo = betrieb?.logo_pfad ? await laden(db, betrieb.logo_pfad) : null;
  return {
    inhalt,
    version: v.version,
    hash: v.hash,
    betriebAnschrift: betrieb?.anschrift ?? null,
    betriebKontakt: [betrieb?.telefon, betrieb?.email].filter(Boolean).join(" · ") || null,
    logo,
    fotos,
    freigabe: freigabe
      ? {
          titel: freigabe.titel,
          ohneVorherige: freigabe.ohne_vorherige_freigabe,
          eintraege: freigabe.entscheidungen.map((e) => ({
            text: `${e.entscheidung === "freigegeben" ? "Freigegeben" : "Abgelehnt"} ${e.zeitpunkt_art === "vorher" ? "vor Beginn" : "nachträglich"} von ${e.name}, ${zeit(e.entschieden_am)}`,
          })),
        }
      : null,
    unterschrift: u ? { name: u.name, zeitpunkt: zeit(u.unterschrieben_am), bild, hash: u.version_hash } : null,
  };
}

/** Daten für das Freigabe-PDF einer Zusatzarbeit. */
export async function freigabePdfDatenLaden(db: SupabaseClient, betriebId: string, zusatzId: string): Promise<FreigabePdfDaten | null> {
  const { ladeZusatz, freigabeAnsicht } = await import("@/lib/verarbeitung/zusatz");
  let z;
  try {
    z = await ladeZusatz(db, betriebId, zusatzId);
  } catch {
    return null;
  }
  const [ansicht, { data: betrieb }, { data: f }] = await Promise.all([
    freigabeAnsicht(db, z),
    db.from("betriebe").select("anschrift, telefon, email, logo_pfad").eq("id", betriebId).single(),
    db
      .from("freigaben")
      .select("entscheidung, name, kommentar, zeitpunkt_art, inhalt_hash, entschieden_am")
      .eq("betrieb_id", betriebId)
      .eq("zusatzarbeit_id", zusatzId)
      .order("entschieden_am"),
  ]);
  const logo = betrieb?.logo_pfad ? await laden(db, betrieb.logo_pfad) : null;
  return {
    ansicht,
    angefragtAm: z.freigabe_angefragt_am ? zeit(z.freigabe_angefragt_am) : null,
    ohneVorherige: z.ohne_vorherige_freigabe,
    betriebAnschrift: betrieb?.anschrift ?? null,
    betriebKontakt: [betrieb?.telefon, betrieb?.email].filter(Boolean).join(" · ") || null,
    logo,
    entscheidungen: (f ?? []).map((e) => ({
      entscheidung: e.entscheidung,
      name: e.name,
      kommentar: e.kommentar,
      vorher: e.zeitpunkt_art === "vorher",
      zeitpunkt: zeit(e.entschieden_am),
      hash: e.inhalt_hash,
    })),
  };
}
