/**
 * Feste Zustandsmaschinen. Jeder Statuswechsel im Code läuft über
 * `pruefeUebergang`; unerlaubte Übergänge werfen einen Fehler.
 */

export const BERICHT_STATUS = ["entwurf", "bestaetigt", "unterschrieben", "geprueft", "uebergeben"] as const;
export type BerichtStatus = (typeof BERICHT_STATUS)[number];

const berichtUebergaenge: Record<BerichtStatus, readonly BerichtStatus[]> = {
  entwurf: ["bestaetigt"],
  // Änderung nach Bestätigung erzeugt eine neue Version und bleibt "bestaetigt".
  bestaetigt: ["bestaetigt", "unterschrieben", "geprueft"],
  // Änderung nach Unterschrift: neue Version, zurück auf "bestaetigt" (neue Unterschrift nötig).
  unterschrieben: ["bestaetigt", "geprueft"],
  geprueft: ["bestaetigt", "uebergeben"],
  uebergeben: [],
};

export const ZUSATZARBEIT_STATUS = [
  "entwurf",
  "beim_kunden",
  "freigegeben",
  "abgelehnt",
  "keine_antwort",
  "erledigt",
  "unterschrieben",
  "abrechnungsbereit",
  "uebergeben",
] as const;
export type ZusatzarbeitStatus = (typeof ZUSATZARBEIT_STATUS)[number];

const zusatzarbeitUebergaenge: Record<ZusatzarbeitStatus, readonly ZusatzarbeitStatus[]> = {
  entwurf: ["beim_kunden", "erledigt"],
  // "erledigt" ohne Freigabe nur mit dauerhafter Markierung "ohne vorherige Freigabe" (siehe zusatz.ts).
  beim_kunden: ["freigegeben", "abgelehnt", "keine_antwort", "erledigt"],
  keine_antwort: ["beim_kunden", "freigegeben", "abgelehnt", "erledigt"],
  freigegeben: ["erledigt"],
  abgelehnt: ["erledigt"],
  erledigt: ["unterschrieben", "abrechnungsbereit"],
  unterschrieben: ["abrechnungsbereit", "erledigt"],
  abrechnungsbereit: ["uebergeben", "erledigt"],
  uebergeben: [],
};

export class UnerlaubterUebergang extends Error {
  constructor(objekt: string, von: string, nach: string) {
    super(`Unerlaubter Statuswechsel für ${objekt}: ${von} → ${nach}`);
    this.name = "UnerlaubterUebergang";
  }
}

export function pruefeBerichtUebergang(von: BerichtStatus, nach: BerichtStatus): void {
  if (!berichtUebergaenge[von].includes(nach)) throw new UnerlaubterUebergang("Bericht", von, nach);
}

export function pruefeZusatzarbeitUebergang(von: ZusatzarbeitStatus, nach: ZusatzarbeitStatus): void {
  if (!zusatzarbeitUebergaenge[von].includes(nach)) throw new UnerlaubterUebergang("Zusatzarbeit", von, nach);
}

export const BERICHT_STATUS_TEXT: Record<BerichtStatus, string> = {
  entwurf: "Beim Monteur in Arbeit",
  bestaetigt: "Vom Monteur bestätigt",
  unterschrieben: "Vom Kunden unterschrieben",
  geprueft: "Geprüft, abrechnungsbereit",
  uebergeben: "Übergeben",
};

export const ZUSATZARBEIT_STATUS_TEXT: Record<ZusatzarbeitStatus, string> = {
  entwurf: "Entwurf beim Monteur",
  beim_kunden: "Wartet auf Freigabe",
  freigegeben: "Freigegeben",
  abgelehnt: "Abgelehnt",
  keine_antwort: "Keine Antwort",
  erledigt: "Erledigt",
  unterschrieben: "Unterschrieben",
  abrechnungsbereit: "Abrechnungsbereit",
  uebergeben: "Übergeben",
};
