/*
 * CSV für deutsche Tabellenprogramme: Semikolon, Dezimalkomma, UTF-8 mit BOM,
 * Zeilenende CRLF. Zellen, die mit = + - @ beginnen, werden entschärft,
 * damit Excel sie nicht als Formel ausführt.
 */

export type Zelle = string | number | null | undefined;

export function zelle(w: Zelle): string {
  if (w === null || w === undefined) return "";
  let t = typeof w === "number" ? w.toLocaleString("de-DE", { useGrouping: false, maximumFractionDigits: 2 }) : w;
  if (typeof w === "string" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function csv(kopf: string[], zeilen: Zelle[][]): string {
  return "﻿" + [kopf, ...zeilen].map((z) => z.map(zelle).join(";")).join("\r\n") + "\r\n";
}

/** Betrag in Euro mit zwei Nachkommastellen, ohne Währungszeichen (für Tabellen). */
export function euroZahl(cent: number | null): string {
  return cent === null ? "" : (cent / 100).toFixed(2).replace(".", ",");
}

export function stunden(minuten: number): number {
  return Math.round((minuten / 60) * 100) / 100;
}

export const ABRECHNUNG_KOPF = [
  "Typ",
  "Datum",
  "Kunde",
  "Baustelle",
  "Auftragsnummer",
  "Berichtsart",
  "Bericht-ID",
  "Version",
  "Status",
  "Zusatzarbeit",
  "Freigabe",
  "Mitarbeiter",
  "Personalnummer",
  "Von",
  "Bis",
  "Pause (Min.)",
  "Stunden",
  "Material",
  "Artikelnummer",
  "Menge",
  "Einheit",
  "Einzelpreis netto",
  "Betrag netto",
  "Tätigkeit",
];

export type AbrechnungsPosten = {
  typ: "Stunden" | "Material";
  datum: string;
  kunde: string;
  baustelle: string;
  auftragsnummer: string | null;
  berichtsart: string;
  berichtId: string;
  version: number;
  status: string;
  zusatzarbeit: string | null;
  freigabe: string | null;
  mitarbeiter?: string | null;
  personalnummer?: string | null;
  von?: string | null;
  bis?: string | null;
  pause?: number | null;
  minuten?: number;
  material?: string;
  artikelnummer?: string | null;
  menge?: number | null;
  einheit?: string | null;
  einzelCent: number | null;
  betragCent: number | null;
  taetigkeit: string | null;
};

export function abrechnungCsv(posten: AbrechnungsPosten[]): string {
  return csv(
    ABRECHNUNG_KOPF,
    posten.map((p) => [
      p.typ,
      p.datum.split("-").reverse().join("."),
      p.kunde,
      p.baustelle,
      p.auftragsnummer,
      p.berichtsart,
      p.berichtId,
      p.version,
      p.status,
      p.zusatzarbeit,
      p.freigabe,
      p.mitarbeiter,
      p.personalnummer,
      p.von?.slice(0, 5),
      p.bis?.slice(0, 5),
      p.pause,
      p.minuten !== undefined ? stunden(p.minuten) : null,
      p.material,
      p.artikelnummer,
      p.menge,
      p.einheit,
      euroZahl(p.einzelCent),
      euroZahl(p.betragCent),
      p.taetigkeit,
    ]),
  );
}
