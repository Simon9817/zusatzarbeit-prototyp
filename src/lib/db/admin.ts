import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | undefined;

/**
 * Datenbankzugang mit Service-Schlüssel. Umgeht Row Level Security.
 * Nur für die Hintergrundverarbeitung und Kundenlinks verwenden und dort
 * IMMER nach betrieb_id filtern.
 */
export function adminDb(): SupabaseClient {
  if (!client) {
    const e = env();
    client = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
