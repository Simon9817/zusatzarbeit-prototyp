import type { Audio, SpeechProvider, Transkript } from "./types";

/**
 * BEISPIELMODUS – keine echte Spracherkennung.
 * Erkennt nur die vorbereiteten Demo-Sprachnachrichten, die ihr Transkript
 * mitbringen. Echte Aufnahmen werden nicht geraten, sondern abgelehnt.
 */
export class BeispielSpeechProvider implements SpeechProvider {
  async transkribieren(audio: Audio): Promise<Transkript> {
    if (audio.beispielTranskript) {
      return { ok: true, text: audio.beispielTranskript, quelle: "beispiel", beispiel: true };
    }
    return { ok: false, grund: "nicht_verfuegbar" };
  }
}
