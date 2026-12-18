import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";

const leerAlsUndefined = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

// Ohne APP_URL: auf Vercel die feste Projektadresse, sonst localhost.
function standardAdresse(): string {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : "http://localhost:3000";
}

const EnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
  // Häufiger Einrichtungsfehler: Publishable key statt Secret key eingefügt.
  SUPABASE_SECRET_KEY: z
    .string()
    .min(10)
    .refine((v) => !v.startsWith("sb_publishable_"), "Publishable key statt Secret key eingetragen"),
  APP_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : standardAdresse()),
    z.string().url(),
  ),
  ANTHROPIC_API_KEY: leerAlsUndefined,
  KI_MODELL: z.string().default("claude-sonnet-5-5"),
  MISTRAL_API_KEY: leerAlsUndefined,
  MISTRAL_BASE_URL: z.string().url().default("https://api.mistral.ai"),
  SPRACH_MODELL: z.string().default("voxtral-mini-transcribe-3"),
  DEEPGRAM_API_KEY: leerAlsUndefined,
  DEEPGRAM_BASE_URL: z.string().url().default("https://api.eu.deepgram.com"),
  DEEPGRAM_MODELL: z.string().default("nova-3"),
  VERARBEITUNG_SCHLUESSEL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined))
    .refine((v) => v === undefined || v.length >= 16, "mindestens 16 Zeichen"),
});

export type Env = z.infer<typeof EnvSchema> & { VERARBEITUNG_SCHLUESSEL: string };

let cache: Env | undefined;

export function env(): Env {
  if (!cache) {
    const ergebnis = EnvSchema.safeParse(process.env);
    if (!ergebnis.success) {
      const felder = ergebnis.error.issues.map((i) => `${i.path.join(".")} (${i.message})`).join(", ");
      throw new Error(`Umgebungsvariablen fehlen oder sind ungültig: ${felder}. Siehe .env.example`);
    }
    const daten = ergebnis.data;
    // Ohne eigenen Wert: aus dem Secret key ableiten (bleibt geheim und stabil).
    if (!daten.VERARBEITUNG_SCHLUESSEL) {
      daten.VERARBEITUNG_SCHLUESSEL = createHash("sha256")
        .update(`verarbeitung:${daten.SUPABASE_SECRET_KEY}`)
        .digest("hex");
    }
    cache = daten as Env;
  }
  return cache;
}

export function beispielModus() {
  const e = env();
  return { ki: !e.ANTHROPIC_API_KEY, sprache: !e.MISTRAL_API_KEY && !e.DEEPGRAM_API_KEY };
}
