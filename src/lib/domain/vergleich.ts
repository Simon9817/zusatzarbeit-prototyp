import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";
import { minutenAlsText } from "./zeit";

const menge = (m: { menge: number | null; einheit: string | null }) => `${m.menge === null ? "?" : m.menge.toLocaleString("de-DE")}${m.einheit ? ` ${m.einheit}` : ""}`;
const zeit = (s: BerichtInhalt["stunden"][number]) => `${s.von && s.bis ? `${s.von}–${s.bis}, ` : ""}${minutenAlsText(s.dauer_minuten)}`;

/** Lesbare Liste der Unterschiede zwischen zwei Berichtsversionen. */
export function versionsUnterschiede(alt: BerichtInhalt, neu: BerichtInhalt): string[] {
  const u: string[] = [];
  if ((alt.taetigkeit ?? "") !== (neu.taetigkeit ?? "")) u.push(`Arbeit: „${alt.taetigkeit ?? "–"}“ → „${neu.taetigkeit ?? "–"}“`);
  if ((alt.behinderung ?? "") !== (neu.behinderung ?? "")) u.push(`Behinderung: „${alt.behinderung ?? "–"}“ → „${neu.behinderung ?? "–"}“`);
  if (alt.baustelle !== neu.baustelle) u.push(`Baustelle: ${alt.baustelle} → ${neu.baustelle}`);

  const sName = (s: BerichtInhalt["stunden"][number]) => s.name ?? "?";
  for (const s of neu.stunden) {
    const a = alt.stunden.find((x) => sName(x) === sName(s));
    if (!a) u.push(`Zeit neu: ${sName(s)} ${zeit(s)}`);
    else if (zeit(a) !== zeit(s) || a.pause_minuten !== s.pause_minuten) u.push(`Zeit ${sName(s)}: ${zeit(a)} → ${zeit(s)}`);
  }
  for (const a of alt.stunden) if (!neu.stunden.some((s) => sName(s) === sName(a))) u.push(`Zeit gestrichen: ${sName(a)} ${zeit(a)}`);

  const key = (m: { bezeichnung: string }) => m.bezeichnung.trim().toLowerCase();
  for (const m of neu.material) {
    const a = alt.material.find((x) => key(x) === key(m));
    if (!a) u.push(`Material neu: ${menge(m)} ${m.bezeichnung}`);
    else if (menge(a) !== menge(m)) u.push(`Material ${m.bezeichnung}: ${menge(a)} → ${menge(m)}`);
  }
  for (const a of alt.material) if (!neu.material.some((m) => key(m) === key(a))) u.push(`Material gestrichen: ${menge(a)} ${a.bezeichnung}`);
  if (alt.material_keins !== neu.material_keins) u.push(neu.material_keins ? "Jetzt: kein Material" : "Material angegeben");
  const fa = alt.fotos?.length ?? 0;
  const fn = neu.fotos?.length ?? 0;
  if (fa !== fn) u.push(`Fotos: ${fa} → ${fn}`);
  return u;
}
