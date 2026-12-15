import "server-only";
import { env } from "@/lib/env";
import type { AiProvider } from "./ai/types";
import { AnthropicProvider } from "./ai/anthropic";
import { BeispielAiProvider } from "./ai/beispiel";
import type { SpeechProvider } from "./speech/types";
import { MistralSpeechProvider } from "./speech/mistral";
import { BeispielSpeechProvider } from "./speech/beispiel";
import type { MessagingProvider } from "./messaging/types";
import { SimulatorMessaging } from "./messaging/simulator";

export function aiProvider(): AiProvider {
  const e = env();
  return e.ANTHROPIC_API_KEY ? new AnthropicProvider(e.ANTHROPIC_API_KEY, e.KI_MODELL) : new BeispielAiProvider();
}

export function speechProvider(): SpeechProvider {
  const e = env();
  return e.MISTRAL_API_KEY
    ? new MistralSpeechProvider(e.MISTRAL_API_KEY, e.SPRACH_MODELL, e.MISTRAL_BASE_URL)
    : new BeispielSpeechProvider();
}

export function messagingProvider(kanal: "simulator" | "whatsapp"): MessagingProvider {
  if (kanal === "whatsapp") throw new Error("WhatsApp-Anbindung folgt in Etappe 6");
  return new SimulatorMessaging();
}
