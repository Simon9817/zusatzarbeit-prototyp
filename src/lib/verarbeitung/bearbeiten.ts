import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { berechneDauer } from "@/lib/domain/zeit";
import { ereignis, ladeBericht, ladePositionen, versionAnlegen } from "./bericht";
import { nachAenderung } from "./unterschrift";

const Uhr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();

export const BearbeitungSchema = z.object({
  taetigkeit: z.string().trim().min(2, "Bitte die Arbeit beschreiben.").max(2000),
  behinderung: z.string().trim().max(1000).transform((v) => v || null),
  grund: z.string().trim().min(3, "Bitte einen Grund für die Änderung angeben.").max(300),
  stunden: z
    .array(
      z.object({
        id: z.string().uuid().nullable(),
        name: z.string().trim().min(1, "Bitte bei jeder Zeit eine Person angeben.").max(100),
        von: Uhr,
        bis: Uhr,
        pause: z.number().int().min(0).max(600).nullable(),
        dauer: z.number().min(0).max(24).nullable(),
      }),
    )
    .max(20),
  material: z
    .array(
      z.object({
        id: z.string().uuid().nullable(),
        bezeichnung: z.string().trim().min(1, "Bitte jedem Material eine Bezeichnung geben.").max(200),
        menge: z.number().min(0).max(100000).nullable(),
        einheit: z.string().trim().max(20).transform((v) => v || null).nullable(),
      }),
    )
    .max(50),
});
export type Bearbeitung = z.infer<typeof BearbeitungSchema>;

/**
 * Büro ändert einen bestätigten Bericht. Geänderte Werte verlieren ihre
 * Nachrichten-Quelle (sie stammen jetzt vom Büro), unveränderte behalten sie.
 * Es entsteht immer eine neue Version; eine Unterschrift gilt nur für die alte.
 */
export async function berichtBearbeiten(
  db: SupabaseClient,
  betriebId: string,
  berichtId: string,
  e: Bearbeitung,
  akteur: string,
): Promise<{ ok: true; version: number } | { ok: false; fehler: string }> {
  const bericht = await ladeBericht(db, betriebId, berichtId);
  if (bericht.status === "entwurf" || bericht.status === "uebergeben") return { ok: false, fehler: "Dieser Bericht kann im Büro nicht geändert werden." };
  const alt = await ladePositionen(db, betriebId, berichtId);
  const jetzt = new Date().toISOString();
  let geaendert = false;

  if (e.taetigkeit !== bericht.taetigkeit || e.behinderung !== bericht.behinderung) {
    const upd: Record<string, unknown> = { aktualisiert_am: jetzt };
    if (e.taetigkeit !== bericht.taetigkeit) Object.assign(upd, { taetigkeit: e.taetigkeit, taetigkeit_quelle_id: null, taetigkeit_zitat: null });
    if (e.behinderung !== bericht.behinderung) Object.assign(upd, { behinderung: e.behinderung, behinderung_quelle_id: null });
    await db.from("berichte").update(upd).eq("betrieb_id", betriebId).eq("id", berichtId);
    geaendert = true;
  }

  // Zeiten: Dauer rechnet der Code.
  const stundenNeu = [];
  for (const s of e.stunden) {
    const r = berechneDauer({ von: s.von, bis: s.bis, dauerStunden: s.dauer, pauseMinuten: s.pause });
    if (!r.ok) return { ok: false, fehler: `Zeit von ${s.name}: ${r.grund === "widerspruch" ? "Uhrzeiten und Dauer passen nicht zusammen." : "Bitte von–bis oder eine Dauer angeben."}` };
    stundenNeu.push({ ...s, r });
  }
  for (const a of alt.stunden) {
    if (!e.stunden.some((s) => s.id === a.id)) {
      await db.from("stunden").delete().eq("betrieb_id", betriebId).eq("id", a.id);
      geaendert = true;
    }
  }
  for (const s of stundenNeu) {
    const a = alt.stunden.find((x) => x.id === s.id);
    const werte = {
      mitarbeiter_name: s.name,
      von: s.r.von,
      bis: s.r.bis,
      pause_minuten: s.r.pauseMinuten,
      dauer_minuten: s.r.dauerMinuten,
    };
    if (a) {
      const gleich =
        a.mitarbeiter_name === s.name &&
        (a.von?.slice(0, 5) ?? null) === (s.r.von?.slice(0, 5) ?? null) &&
        (a.bis?.slice(0, 5) ?? null) === (s.r.bis?.slice(0, 5) ?? null) &&
        (a.pause_minuten ?? null) === (s.r.pauseMinuten ?? null) &&
        a.dauer_minuten === s.r.dauerMinuten;
      if (gleich) continue;
      await db
        .from("stunden")
        .update({ ...werte, quelle_nachricht_id: null, quelle_zitat: null, unsicher: false })
        .eq("betrieb_id", betriebId)
        .eq("id", a.id);
    } else {
      await db.from("stunden").insert({ ...werte, betrieb_id: betriebId, bericht_id: berichtId, datum: bericht.datum });
    }
    geaendert = true;
  }

  for (const a of alt.material) {
    if (!e.material.some((m) => m.id === a.id)) {
      await db.from("material").delete().eq("betrieb_id", betriebId).eq("id", a.id);
      geaendert = true;
    }
  }
  for (const m of e.material) {
    const a = alt.material.find((x) => x.id === m.id);
    const werte = { bezeichnung: m.bezeichnung, menge: m.menge, einheit: m.einheit };
    if (a) {
      if (a.bezeichnung === m.bezeichnung && (a.menge === null ? null : Number(a.menge)) === m.menge && (a.einheit ?? null) === m.einheit) continue;
      await db
        .from("material")
        .update({ ...werte, quelle_nachricht_id: null, quelle_zitat: null, unsicher: false })
        .eq("betrieb_id", betriebId)
        .eq("id", a.id);
    } else {
      await db.from("material").insert({ ...werte, betrieb_id: betriebId, bericht_id: berichtId });
    }
    geaendert = true;
  }
  if (e.material.length && bericht.material_keins) await db.from("berichte").update({ material_keins: false }).eq("betrieb_id", betriebId).eq("id", berichtId);

  if (!geaendert) return { ok: false, fehler: "Es wurde nichts geändert." };
  const { version } = await versionAnlegen(db, betriebId, berichtId, akteur, `Im Büro geändert: ${e.grund}`, "bestaetigt");
  await nachAenderung(db, betriebId, berichtId, akteur);
  await ereignis(db, betriebId, "bearbeitet", "bericht", berichtId, akteur, { version });
  return { ok: true, version };
}
