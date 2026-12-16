import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { neuerToken, tokenFormatGueltig, tokenHash } from "@/lib/domain/token";

export const FREIGABE_TAGE = 7;
export const UNTERSCHRIFT_TAGE = 14;

export type LinkZeile = {
  id: string;
  betrieb_id: string;
  zweck: "freigabe" | "unterschrift";
  zusatzarbeit_id: string | null;
  bericht_id: string | null;
  bericht_version: number | null;
  gueltig_bis: string;
  widerrufen_am: string | null;
  zuletzt_geoeffnet_am: string | null;
  erstellt_am: string;
};

export type LinkZiel =
  | { zweck: "freigabe"; zusatzarbeitId: string }
  | { zweck: "unterschrift"; berichtId: string; version: number };

export function linkUrl(token: string) {
  return `${env().APP_URL.replace(/\/$/, "")}/k/${token}`;
}

/** Legt einen Kundenlink an. Der Token wird nur einmal zurückgegeben, gespeichert wird sein Hash. */
export async function linkAnlegen(db: SupabaseClient, betriebId: string, ziel: LinkZiel, tage: number) {
  const token = neuerToken();
  const gueltigBis = new Date(Date.now() + tage * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("kundenlinks")
    .insert({
      betrieb_id: betriebId,
      token_hash: tokenHash(token),
      zweck: ziel.zweck,
      zusatzarbeit_id: ziel.zweck === "freigabe" ? ziel.zusatzarbeitId : null,
      bericht_id: ziel.zweck === "unterschrift" ? ziel.berichtId : null,
      bericht_version: ziel.zweck === "unterschrift" ? ziel.version : null,
      gueltig_bis: gueltigBis,
    })
    .select("id")
    .single();
  if (error) throw new Error("Kundenlink konnte nicht angelegt werden");
  return { id: data.id as string, token, url: linkUrl(token), gueltigBis };
}

export type LinkAufloesung =
  | { zustand: "unbekannt" }
  | { zustand: "widerrufen" | "abgelaufen" | "gueltig"; link: LinkZeile };

/** Sucht den Link zum Token. Ungültige Formate werden gar nicht erst gesucht. */
export async function linkAufloesen(db: SupabaseClient, token: string): Promise<LinkAufloesung> {
  if (!tokenFormatGueltig(token)) return { zustand: "unbekannt" };
  const { data } = await db.from("kundenlinks").select("*").eq("token_hash", tokenHash(token)).maybeSingle();
  if (!data) return { zustand: "unbekannt" };
  const link = data as LinkZeile;
  if (link.widerrufen_am) return { zustand: "widerrufen", link };
  if (new Date(link.gueltig_bis).getTime() < Date.now()) return { zustand: "abgelaufen", link };
  return { zustand: "gueltig", link };
}

export async function linkGeoeffnet(db: SupabaseClient, link: LinkZeile) {
  await db
    .from("kundenlinks")
    .update({ zuletzt_geoeffnet_am: new Date().toISOString() })
    .eq("betrieb_id", link.betrieb_id)
    .eq("id", link.id);
}

/** Widerruft alle offenen Links zu einer Zusatzarbeit oder einem Bericht (optional nur ältere Versionen). */
export async function linksWiderrufen(
  db: SupabaseClient,
  betriebId: string,
  ziel: { zusatzarbeitId: string } | { berichtId: string; vorVersion?: number },
) {
  let q = db
    .from("kundenlinks")
    .update({ widerrufen_am: new Date().toISOString() })
    .eq("betrieb_id", betriebId)
    .is("widerrufen_am", null);
  if ("zusatzarbeitId" in ziel) q = q.eq("zusatzarbeit_id", ziel.zusatzarbeitId);
  else {
    q = q.eq("bericht_id", ziel.berichtId);
    if (ziel.vorVersion !== undefined) q = q.lt("bericht_version", ziel.vorVersion);
  }
  await q;
}

export async function linkWiderrufen(db: SupabaseClient, betriebId: string, linkId: string) {
  const { error } = await db
    .from("kundenlinks")
    .update({ widerrufen_am: new Date().toISOString() })
    .eq("betrieb_id", betriebId)
    .eq("id", linkId)
    .is("widerrufen_am", null);
  if (error) throw new Error("Link konnte nicht widerrufen werden");
}
