import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ereignis, ladeBericht, statusSetzen, type BerichtInhalt } from "./bericht";
import { UNTERSCHRIFT_TAGE, linkAnlegen, linksWiderrufen, type LinkZeile } from "./kundenlink";
import { anMonteurSenden, mitarbeiterLaden } from "./senden";
import { ladeZusatz, zusatzStatus, type ZusatzZeile } from "./zusatz";

/** Neuer Unterschrift-Link für die aktuelle Version. Ältere, offene Links werden ungültig. */
export async function unterschriftLinkAnlegen(db: SupabaseClient, betriebId: string, berichtId: string, akteur: string) {
  const bericht = await ladeBericht(db, betriebId, berichtId);
  if (bericht.version < 1) throw new Error("Bericht hat noch keine bestätigte Version");
  await linksWiderrufen(db, betriebId, { berichtId });
  const link = await linkAnlegen(db, betriebId, { zweck: "unterschrift", berichtId, version: bericht.version }, UNTERSCHRIFT_TAGE);
  await ereignis(db, betriebId, "link", "bericht", berichtId, akteur, { zweck: "unterschrift", version: bericht.version, link_id: link.id });
  return link;
}

export type FreigabeInfo = {
  titel: string;
  ohne_vorherige_freigabe: boolean;
  entscheidungen: { entscheidung: string; name: string; zeitpunkt_art: string; entschieden_am: string; kommentar: string | null }[];
};

export type UnterschriftInfo = { name: string; unterschrieben_am: string; version_hash: string; bild_pfad: string | null; bericht_version: number };

export async function freigabeInfo(db: SupabaseClient, betriebId: string, berichtId: string): Promise<FreigabeInfo | null> {
  const { data } = await db.from("zusatzarbeiten").select("id").eq("betrieb_id", betriebId).eq("bericht_id", berichtId).limit(1).maybeSingle();
  if (!data) return null;
  const z = await ladeZusatz(db, betriebId, data.id);
  const { data: f } = await db
    .from("freigaben")
    .select("entscheidung, name, zeitpunkt_art, entschieden_am, kommentar")
    .eq("betrieb_id", betriebId)
    .eq("zusatzarbeit_id", z.id)
    .order("entschieden_am");
  return { titel: z.titel, ohne_vorherige_freigabe: z.ohne_vorherige_freigabe, entscheidungen: f ?? [] };
}

export type UnterschriftAnsicht = {
  inhalt: BerichtInhalt;
  version: number;
  hash: string;
  aktuelleVersion: number;
  freigabe: FreigabeInfo | null;
  unterschrift: UnterschriftInfo | null;
};

export async function unterschriftAnsicht(db: SupabaseClient, link: LinkZeile): Promise<UnterschriftAnsicht | null> {
  if (link.zweck !== "unterschrift" || !link.bericht_id || !link.bericht_version) return null;
  const b = link.betrieb_id;
  const [{ data: v }, bericht, { data: u }] = await Promise.all([
    db.from("bericht_versionen").select("inhalt, hash, version").eq("betrieb_id", b).eq("bericht_id", link.bericht_id).eq("version", link.bericht_version).single(),
    ladeBericht(db, b, link.bericht_id),
    db
      .from("unterschriften")
      .select("name, unterschrieben_am, version_hash, bild_pfad, bericht_version")
      .eq("betrieb_id", b)
      .eq("bericht_id", link.bericht_id)
      .eq("bericht_version", link.bericht_version)
      .maybeSingle(),
  ]);
  if (!v) return null;
  return {
    inhalt: v.inhalt as BerichtInhalt,
    version: v.version,
    hash: v.hash,
    aktuelleVersion: bericht.version,
    freigabe: await freigabeInfo(db, b, link.bericht_id),
    unterschrift: (u as UnterschriftInfo | null) ?? null,
  };
}

const PNG = [0x89, 0x50, 0x4e, 0x47];

export type UnterschriftErgebnis = { ok: true } | { ok: false; grund: "veraltet" | "schon_unterschrieben" | "ungueltig" };

/**
 * Speichert die Unterschrift für genau diese Berichtsversion (Name, Zeit, Hash der Version).
 * Ändert sich der Bericht danach, entsteht eine neue Version, die neu unterschrieben werden muss.
 */
export async function unterschreiben(
  db: SupabaseClient,
  link: LinkZeile,
  e: { name: string; bild: Uint8Array },
): Promise<UnterschriftErgebnis> {
  if (link.zweck !== "unterschrift" || !link.bericht_id || !link.bericht_version) return { ok: false, grund: "ungueltig" };
  if (e.bild.length < 200 || e.bild.length > 600_000 || !PNG.every((x, i) => e.bild[i] === x)) return { ok: false, grund: "ungueltig" };
  const b = link.betrieb_id;
  const bericht = await ladeBericht(db, b, link.bericht_id);
  if (bericht.version !== link.bericht_version) return { ok: false, grund: "veraltet" };
  if (bericht.status === "unterschrieben") return { ok: false, grund: "schon_unterschrieben" };
  if (bericht.status !== "bestaetigt") return { ok: false, grund: "ungueltig" };
  const { data: v } = await db
    .from("bericht_versionen")
    .select("hash")
    .eq("betrieb_id", b)
    .eq("bericht_id", bericht.id)
    .eq("version", bericht.version)
    .single();
  if (!v) return { ok: false, grund: "ungueltig" };

  const pfad = `${b}/unterschriften/${bericht.id}-v${bericht.version}.png`;
  const up = await db.storage.from("medien").upload(pfad, e.bild, { contentType: "image/png", upsert: false });
  if (up.error && !/exists/i.test(up.error.message)) throw new Error("Unterschrift konnte nicht gespeichert werden");
  const { error } = await db.from("unterschriften").insert({
    betrieb_id: b,
    bericht_id: bericht.id,
    bericht_version: bericht.version,
    version_hash: v.hash,
    name: e.name,
    bild_pfad: pfad,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, grund: "schon_unterschrieben" };
    throw new Error("Unterschrift konnte nicht gespeichert werden");
  }
  await statusSetzen(db, b, bericht.id, "unterschrieben", "kunde");

  const { data: zid } = await db.from("zusatzarbeiten").select("id").eq("betrieb_id", b).eq("bericht_id", bericht.id).limit(1).maybeSingle();
  if (zid) {
    const z: ZusatzZeile = await ladeZusatz(db, b, zid.id);
    if (z.status === "erledigt") await zusatzStatus(db, z, "unterschrieben", "kunde");
  }

  const ma = await mitarbeiterLaden(db, b, bericht.mitarbeiter_id);
  if (ma) {
    await anMonteurSenden(db, {
      betriebId: b,
      mitarbeiter: ma,
      texte: [`${e.name} hat den Regiebericht vom ${new Date(bericht.datum).toLocaleDateString("de-DE")} unterschrieben (Version ${bericht.version}).`],
      antwortAuf: null,
      bezug: { bericht: bericht.id },
    });
  }
  return { ok: true };
}

/** Nach einer Änderung: Zusatzarbeit braucht wieder eine Unterschrift. */
export async function nachAenderung(db: SupabaseClient, betriebId: string, berichtId: string, akteur: string) {
  const bericht = await ladeBericht(db, betriebId, berichtId);
  await linksWiderrufen(db, betriebId, { berichtId, vorVersion: bericht.version });
  const { data: zid } = await db.from("zusatzarbeiten").select("id").eq("betrieb_id", betriebId).eq("bericht_id", berichtId).limit(1).maybeSingle();
  if (zid) {
    const z = await ladeZusatz(db, betriebId, zid.id);
    if (z.status === "unterschrieben" || z.status === "abrechnungsbereit") await zusatzStatus(db, z, "erledigt", akteur);
  }
}
