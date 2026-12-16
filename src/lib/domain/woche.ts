/** Kalenderrechnung auf reinen Datumswerten (YYYY-MM-DD), ohne Zeitzonen-Fallen. */

function alsUtc(iso: string): Date {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t));
}
const alsIso = (d: Date) => d.toISOString().slice(0, 10);

export function tageAddieren(iso: string, tage: number): string {
  const d = alsUtc(iso);
  d.setUTCDate(d.getUTCDate() + tage);
  return alsIso(d);
}

/** Montag der Woche, in der das Datum liegt. */
export function wochenbeginn(iso: string): string {
  const tag = alsUtc(iso).getUTCDay(); // 0 = Sonntag
  return tageAddieren(iso, tag === 0 ? -6 : 1 - tag);
}

/** ISO-Kalenderwoche (KW) nach DIN 1355 / ISO 8601. */
export function kalenderwoche(iso: string): number {
  const d = alsUtc(iso);
  const tag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - tag);
  const jahresanfang = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - jahresanfang) / 86400000 + 1) / 7);
}

export function wochentage(montag: string): string[] {
  return Array.from({ length: 7 }, (_, i) => tageAddieren(montag, i));
}

export const WOCHENTAG_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
