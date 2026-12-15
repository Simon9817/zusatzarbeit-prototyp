import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { KiAuswertungSchema, type KiEingabe } from "@/lib/ki/schema";
import { SYSTEM_PROMPT, nutzerNachricht } from "@/lib/ki/prompt";
import { KiUngueltig, type AiProvider, type KiErgebnis } from "./types";

export class AnthropicProvider implements AiProvider {
  private client: Anthropic;
  constructor(
    apiKey: string,
    private modell: string,
  ) {
    this.client = new Anthropic({ apiKey });
  }

  async auswerten(eingabe: KiEingabe): Promise<KiErgebnis> {
    // Regel: ungültige Ausgabe einmal wiederholen, danach ans Büro geben.
    let letzterFehler = "";
    for (let versuch = 0; versuch < 2; versuch++) {
      const antwort = await this.client.beta.messages.parse({
        model: this.modell,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: nutzerNachricht(eingabe) }],
        output_config: { effort: "medium", format: betaZodOutputFormat(KiAuswertungSchema) },
        // Bei einer Ablehnung durch Sicherheitsfilter springt ein Ersatzmodell ein.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      if (antwort.stop_reason === "refusal") {
        letzterFehler = "Anfrage abgelehnt";
        continue;
      }
      if (antwort.stop_reason === "max_tokens") {
        letzterFehler = "Antwort abgeschnitten";
        continue;
      }
      const geprueft = KiAuswertungSchema.safeParse(antwort.parsed_output);
      if (geprueft.success) return { auswertung: geprueft.data, modell: antwort.model, beispiel: false };
      letzterFehler = "Schema verletzt";
    }
    throw new KiUngueltig(letzterFehler);
  }
}
