export type Transkript =
  | { ok: true; text: string; quelle: string; beispiel: boolean }
  | { ok: false; grund: "unverstaendlich" | "nicht_verfuegbar" | "fehler" };

export type Audio = { daten: Uint8Array; mime: string; dateiname: string; beispielTranskript?: string };

export interface SpeechProvider {
  transkribieren(audio: Audio): Promise<Transkript>;
}
