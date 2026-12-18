import "server-only";
import type { Audio, SpeechProvider, Transkript } from "./types";

/**
 * Deepgram Spracherkennung (Aufnahmen, nicht live).
 * API: POST {base}/v1/listen?model=…&language=de, Rohdaten im Body, Header "Authorization: Token …".
 * Standard ist der EU-Endpunkt (api.eu.deepgram.com).
 */
export class DeepgramSpeechProvider implements SpeechProvider {
  constructor(
    private apiKey: string,
    private modell: string,
    private baseUrl: string,
  ) {}

  async transkribieren(audio: Audio): Promise<Transkript> {
    const url = new URL(`${this.baseUrl}/v1/listen`);
    url.searchParams.set("model", this.modell);
    url.searchParams.set("language", "de");
    url.searchParams.set("smart_format", "true");
    url.searchParams.set("numerals", "true");
    for (const w of (audio.fachwoerter ?? []).slice(0, 100)) url.searchParams.append("keyterm", w);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Token ${this.apiKey}`, "Content-Type": audio.mime || "application/octet-stream" },
        body: new Uint8Array(audio.daten),
      });
      if (!res.ok) return { ok: false, grund: "fehler" };
      const json = (await res.json()) as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } };
      const text = json.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";
      if (text.length < 3) return { ok: false, grund: "unverstaendlich" };
      return { ok: true, text, quelle: `deepgram:${this.modell}`, beispiel: false };
    } catch {
      return { ok: false, grund: "fehler" };
    }
  }
}
