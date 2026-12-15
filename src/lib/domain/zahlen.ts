/**
 * Prüft, ob eine von der KI gelieferte Zahl wirklich im zitierten Text steht.
 * Schutz gegen erfundene Werte: steht die Zahl nicht im Zitat, gilt sie als unsicher.
 */

const ZAHLWOERTER: Record<string, number> = {
  null: 0, ein: 1, eins: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, zwo: 2, drei: 3, vier: 4,
  fünf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, zwoelf: 12,
  dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19,
  zwanzig: 20, dreißig: 30, dreissig: 30, vierzig: 40, fünfzig: 50, hundert: 100,
  halb: 0.5, halbe: 0.5, halben: 0.5, anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5,
  dreiviertel: 0.75, viertel: 0.25, paar: 2, dutzend: 12,
};

export function zahlenImText(text: string): number[] {
  const t = text.toLowerCase();
  const gefunden: number[] = [];
  for (const m of t.matchAll(/\d+(?:[.,]\d+)?/g)) gefunden.push(Number(m[0].replace(",", ".")));
  // "halb elf" = 10:30 → 10.5 und 30 auch als Teilwerte zulassen
  for (const m of t.matchAll(/[a-zäöüß]+/g)) {
    const w = m[0];
    if (w in ZAHLWOERTER) gefunden.push(ZAHLWOERTER[w]);
    const und = /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(zwanzig|dreißig|vierzig|fünfzig)$/.exec(w);
    if (und) gefunden.push(ZAHLWOERTER[und[1]] + ZAHLWOERTER[und[2]]);
  }
  return gefunden;
}

/** true, wenn die Zahl (oder eine plausible Schreibweise) im Text vorkommt. */
export function zahlBelegt(zahl: number, text: string): boolean {
  const vorhanden = zahlenImText(text);
  if (vorhanden.some((z) => Math.abs(z - zahl) < 1e-9)) return true;
  // Kombinationen wie "zweieinhalb", "2 1/2", "drei Stunden und ne halbe"
  for (const a of vorhanden) for (const b of vorhanden) if (Math.abs(a + b - zahl) < 1e-9 && b < 1) return true;
  return false;
}

/** Normalisiert Text für die Suche nach Zitaten. */
export function normalisiere(text: string): string {
  return text
    .toLowerCase()
    .replace(/[„“"'’`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** true, wenn das Zitat (bis auf Leerraum, Groß/Klein, Anführungszeichen) im Text steht. */
export function zitatBelegt(zitat: string, text: string): boolean {
  const z = normalisiere(zitat);
  if (z.length === 0) return false;
  return normalisiere(text).includes(z);
}
