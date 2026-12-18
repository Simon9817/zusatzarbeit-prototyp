/**
 * Vergleich eines Transkripts mit dem, was wirklich gesagt wurde.
 * Wortfehlerrate (WER) = (Ersetzungen + Auslassungen + Einfügungen) / Wörter im Original.
 * Zahlwörter werden vorher in Ziffern umgewandelt, damit „zwölf“ und „12“ gleich zählen.
 */
const ZAHLWORT: Record<string, string> = {
  null: "0", ein: "1", eins: "1", eine: "1", einen: "1", zwei: "2", zwo: "2", drei: "3", vier: "4", fünf: "5", sechs: "6",
  sieben: "7", acht: "8", neun: "9", zehn: "10", elf: "11", zwölf: "12", dreizehn: "13", vierzehn: "14", fünfzehn: "15",
  sechzehn: "16", siebzehn: "17", achtzehn: "18", neunzehn: "19", zwanzig: "20", dreißig: "30", vierzig: "40", fünfzig: "50", hundert: "100",
};

export function woerter(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ZAHLWORT[w] ?? w);
}

export function wortfehlerrate(original: string, erkannt: string): number {
  const a = woerter(original);
  const b = woerter(erkannt);
  if (a.length === 0) return b.length === 0 ? 0 : 1;
  let vorher = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const jetzt = [i];
    for (let j = 1; j <= b.length; j++) {
      jetzt[j] = Math.min(vorher[j] + 1, jetzt[j - 1] + 1, vorher[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    vorher = jetzt;
  }
  return vorher[b.length] / a.length;
}

/**
 * Die Wörter, auf die es ankommt: Zahlen und Fachwörter des Betriebs aus dem Original.
 * Zählt, wie viele davon im erkannten Text stehen.
 */
export function wichtigeWoerter(original: string, erkannt: string, fachwoerter: string[]) {
  const fach = new Set(fachwoerter.flatMap((f) => woerter(f)).filter((w) => w.length >= 2));
  const wichtig = [...new Set(woerter(original).filter((w) => /\d/.test(w) || fach.has(w)))];
  const erkanntSet = new Set(woerter(erkannt));
  const fehlend = wichtig.filter((w) => !erkanntSet.has(w));
  return { gesamt: wichtig.length, gefunden: wichtig.length - fehlend.length, fehlend };
}
