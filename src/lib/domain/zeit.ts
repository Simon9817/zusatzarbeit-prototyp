/** Alle Zeitrechnungen macht der Code, nie die KI. */

const UHRZEIT = /^(\d{1,2}):(\d{2})$/;

export function uhrzeitZuMinuten(uhrzeit: string): number | null {
  const m = UHRZEIT.exec(uhrzeit.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

export type ZeitEingabe = {
  von: string | null;
  bis: string | null;
  dauerStunden: number | null;
  pauseMinuten: number | null;
};

export type ZeitErgebnis =
  | { ok: true; dauerMinuten: number; von: string | null; bis: string | null; pauseMinuten: number }
  | { ok: false; grund: "fehlt" | "ungueltig" | "widerspruch" };

/**
 * Berechnet die Arbeitszeit. Von/Bis hat Vorrang; widerspricht eine zusätzlich
 * genannte Dauer um mehr als 15 Minuten, gilt das als Widerspruch (Rückfrage).
 */
export function berechneDauer(e: ZeitEingabe): ZeitErgebnis {
  const pause = e.pauseMinuten ?? 0;
  if (pause < 0) return { ok: false, grund: "ungueltig" };
  if (e.von && e.bis) {
    const v = uhrzeitZuMinuten(e.von);
    const b = uhrzeitZuMinuten(e.bis);
    if (v === null || b === null) return { ok: false, grund: "ungueltig" };
    let spanne = b - v;
    if (spanne <= 0) spanne += 24 * 60; // über Mitternacht
    const dauer = spanne - pause;
    if (dauer <= 0 || dauer > 16 * 60) return { ok: false, grund: "ungueltig" };
    if (e.dauerStunden !== null && Math.abs(e.dauerStunden * 60 - dauer) > 15) {
      return { ok: false, grund: "widerspruch" };
    }
    return { ok: true, dauerMinuten: dauer, von: e.von, bis: e.bis, pauseMinuten: pause };
  }
  if (e.dauerStunden !== null) {
    const dauer = Math.round(e.dauerStunden * 60) - pause;
    if (dauer <= 0 || dauer > 16 * 60) return { ok: false, grund: "ungueltig" };
    return { ok: true, dauerMinuten: dauer, von: e.von, bis: e.bis, pauseMinuten: pause };
  }
  return { ok: false, grund: "fehlt" };
}

export function minutenAlsText(minuten: number): string {
  const h = Math.floor(minuten / 60);
  const m = minuten % 60;
  if (m === 0) return `${h} Std.`;
  if (h === 0) return `${m} Min.`;
  return `${h} Std. ${m} Min.`;
}

export function minutenAlsDezimal(minuten: number): string {
  return (minuten / 60).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function summeMinuten(eintraege: { dauer_minuten: number }[]): number {
  return eintraege.reduce((s, e) => s + e.dauer_minuten, 0);
}

/** Heutiges Datum in deutscher Zeit als YYYY-MM-DD. */
export function heuteIso(jetzt: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(jetzt);
}

export function datumDeutsch(iso: string): string {
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/** "seit 3 Std." – grobe Wartezeit für Listen. */
export function seit(iso: string, jetzt = Date.now()) {
  const min = Math.max(0, Math.round((jetzt - new Date(iso).getTime()) / 60000));
  if (min < 60) return `${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} Std.`;
  return `${Math.round(h / 24)} Tagen`;
}

export function istVorbei(iso: string, jetzt = Date.now()) {
  return new Date(iso).getTime() < jetzt;
}
