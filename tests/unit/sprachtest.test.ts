import { describe, expect, it } from "vitest";
import { wichtigeWoerter, woerter, wortfehlerrate } from "@/lib/sprachtest/wer";

describe("Sprachtest", () => {
  it("normalisiert Zahlwörter, Kommazahlen und Satzzeichen", () => {
    expect(woerter("Zwölf Steckdosen, 1,5 mm². Fertig!")).toEqual(["12", "steckdosen", "1.5", "mm2", "fertig"]);
  });

  it("berechnet die Wortfehlerrate", () => {
    expect(wortfehlerrate("bei berger zwölf steckdosen gesetzt", "Bei Berger 12 Steckdosen gesetzt.")).toBe(0);
    expect(wortfehlerrate("von acht bis zwölf uhr", "von acht bis zwei uhr")).toBeCloseTo(0.2);
    expect(wortfehlerrate("a b c d", "a c d")).toBeCloseTo(0.25);
  });

  it("findet fehlende Zahlen und Fachwörter", () => {
    const r = wichtigeWoerter("sechs LS-Schalter bei Berger von 8 bis 12", "sechs Elles Schalter bei Bergen von 8 bis 12", ["LS-Schalter", "Berger"]);
    expect(r.gesamt).toBe(6);
    expect(r.fehlend).toEqual(["ls", "berger"]);
  });
});

import { afterEach, vi } from "vitest";
import { DeepgramSpeechProvider } from "@/lib/providers/speech/deepgram";
import { MistralSpeechProvider } from "@/lib/providers/speech/mistral";

describe("Sprachdienste (Anfrage-Aufbau, ohne Netz)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const audio = { daten: new Uint8Array([1, 2, 3]), mime: "audio/ogg", dateiname: "a.ogg", fachwoerter: ["LS-Schalter", "Berger"] };

  it("Deepgram: EU-Endpunkt, Deutsch, Fachwörter als keyterm", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript: "sechs LS-Schalter bei Berger" }] }] } })));
    vi.stubGlobal("fetch", f);
    const t = await new DeepgramSpeechProvider("k", "nova-3", "https://api.eu.deepgram.com").transkribieren(audio);
    expect(t).toMatchObject({ ok: true, text: "sechs LS-Schalter bei Berger", quelle: "deepgram:nova-3" });
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://api.eu.deepgram.com");
    expect(url.searchParams.get("language")).toBe("de");
    expect(url.searchParams.getAll("keyterm")).toEqual(["LS-Schalter", "Berger"]);
    expect((init.headers as Record<string, string>).Authorization).toBe("Token k");
  });

  it("Mistral: Fachwörter als context_bias, Fehler werden nicht geraten", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ text: "Hallo Berger" })));
    vi.stubGlobal("fetch", f);
    await new MistralSpeechProvider("k", "voxtral-mini-transcribe-3", "https://api.mistral.ai").transkribieren(audio);
    const body = (f.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData;
    expect(body.getAll("context_bias")).toEqual(["LS-Schalter", "Berger"]);
    expect(body.get("model")).toBe("voxtral-mini-transcribe-3");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nein", { status: 500 })));
    expect(await new MistralSpeechProvider("k", "m", "https://api.mistral.ai").transkribieren(audio)).toEqual({ ok: false, grund: "fehler" });
  });
});
