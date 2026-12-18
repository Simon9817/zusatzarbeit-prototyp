import "server-only";
import { env } from "@/lib/env";
import type { AiProvider } from "./ai/types";
import { AnthropicProvider } from "./ai/anthropic";
import { BeispielAiProvider } from "./ai/beispiel";
import type { SpeechProvider } from "./speech/types";
import { MistralSpeechProvider } from "./speech/mistral";
import { BeispielSpeechProvider } from "./speech/beispiel";
import { DeepgramSpeechProvider } from "./speech/deepgram";
import type { MessagingProvider } from "./messaging/types";
import { SimulatorMessaging } from "./messaging/simulator";

export function aiProvider(): AiProvider {
  const e = env();
  return e.ANTHROPIC_API_KEY ? new AnthropicProvider(e.ANTHROPIC_API_KEY, e.KI_MODELL) : new BeispielAiProvider();
}

/** Für die Verarbeitung: Mistral, sonst Deepgram, sonst Beispielmodus. */
export function speechProvider(): SpeechProvider {
  return sprachDienste()[0]?.dienst ?? new BeispielSpeechProvider();
}

/** Alle angeschlossenen Sprachdienste, für den Vergleich auf der Sprachtest-Seite. */
export function sprachDienste(): { name: string; modell: string; dienst: SpeechProvider }[] {
  const e = env();
  const liste: { name: string; modell: string; dienst: SpeechProvider }[] = [];
  if (e.MISTRAL_API_KEY) liste.push({ name: "Mistral", modell: e.SPRACH_MODELL, dienst: new MistralSpeechProvider(e.MISTRAL_API_KEY, e.SPRACH_MODELL, e.MISTRAL_BASE_URL) });
  if (e.DEEPGRAM_API_KEY) liste.push({ name: "Deepgram", modell: e.DEEPGRAM_MODELL, dienst: new DeepgramSpeechProvider(e.DEEPGRAM_API_KEY, e.DEEPGRAM_MODELL, e.DEEPGRAM_BASE_URL) });
  return liste;
}

export function messagingProvider(kanal: "simulator" | "whatsapp"): MessagingProvider {
  if (kanal === "whatsapp") throw new Error("WhatsApp-Anbindung folgt in Etappe 6");
  return new SimulatorMessaging();
}
