/** „68“, „68,50“ oder „68.5“ → Cent. Leer → null. Ungültig → NaN. */
export function euroZuCent(eingabe: string | null | undefined): number | null {
  const t = (eingabe ?? "").trim().replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return Number.NaN;
  return Math.round(n * 100);
}

/** Cent → Eingabetext „68,50“ (leer bei null). */
export function centZuEingabe(cent: number | null | undefined): string {
  if (cent === null || cent === undefined) return "";
  return (cent / 100).toFixed(2).replace(".", ",");
}
