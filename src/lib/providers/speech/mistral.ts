import "server-only";
import type { Audio, SpeechProvider, Transkript } from "./types";

/**
 * Mistral Voxtral Spracherkennung.
 * API: POST {base}/v1/audio/transcriptions (multipart: file, model, language).
 * Für EU-Verarbeitung MISTRAL_BASE_URL auf den EU-Endpunkt setzen.
 */
export class MistralSpeechProvider implements SpeechProvider {
  constructor(
    private apiKey: string,
    private modell: string,
    private baseUrl: string,
  ) {}

  async transkribieren(audio: Audio): Promise<Transkript> {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(audio.daten)], { type: audio.mime }), audio.dateiname);
    form.append("model", this.modell);
    form.append("language", "de");
    // Fachwörter als einzelne Einträge (context_bias), höchstens 100.
    for (const w of (audio.fachwoerter ?? []).slice(0, 100)) form.append("context_bias", w);
    try {
      const res = await fetch(`${this.baseUrl}/v1/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
      });
      if (!res.ok) return { ok: false, grund: "fehler" };
      const json = (await res.json()) as { text?: unknown };
      const text = typeof json.text === "string" ? json.text.trim() : "";
      if (text.length < 3) return { ok: false, grund: "unverstaendlich" };
      return { ok: true, text, quelle: `mistral:${this.modell}`, beispiel: false };
    } catch {
      return { ok: false, grund: "fehler" };
    }
  }
}
