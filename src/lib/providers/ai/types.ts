import type { KiAuswertung, KiEingabe } from "@/lib/ki/schema";

export type KiErgebnis = {
  auswertung: KiAuswertung;
  modell: string;
  /** true = gekennzeichnete Beispielantwort, keine echte KI */
  beispiel: boolean;
};

export class KiUngueltig extends Error {
  constructor(grund: string) {
    super(`KI-Antwort ungültig: ${grund}`);
    this.name = "KiUngueltig";
  }
}

export interface AiProvider {
  auswerten(eingabe: KiEingabe): Promise<KiErgebnis>;
}
