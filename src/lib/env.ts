import "server-only";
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
  SUPABASE_SECRET_KEY: z.string().min(10),
  APP_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim().length > 0 ? v.trim() : standardAdresse()),
    z.string().url(),
  ),
  ANTHROPIC_API_KEY: leerAlsUndefined,
  KI_MODELL: z.string().default("claude-sonnet-5-5"),
  MISTRAL_API_KEY: leerAlsUndefined,
  MISTRAL_BASE_URL: z.string().url().default("https://api.mistral.ai"),
  SPRACH_MODELL: z.string().default("voxtral-mini-latest"),
  VERARBEITUNG_SCHLUESSEL: z.string().min(16),
});

export type Env = z.infer<typeof EnvSchema>;

let cache: Env | undefined;

export function env(): Env {
  if (!cache) {
    const ergebnis = EnvSchema.safeParse(process.env);
    if (!ergebnis.success) {
      const felder = ergebnis.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Umgebungsvariablen fehlen oder sind ungültig: ${felder}. Siehe .env.example`);
    }
    cache = ergebnis.data;
  }
  return cache;
}

export function beispielModus() {
  const e = env();
  return { ki: !e.ANTHROPIC_API_KEY, sprache: !e.MISTRAL_API_KEY };
}
