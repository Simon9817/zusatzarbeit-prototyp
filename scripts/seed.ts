import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { demoZuruecksetzen } from "../src/lib/seed/demo";

config({ path: ".env.local" });

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL und SUPABASE_SECRET_KEY in .env.local fehlen");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const r = await demoZuruecksetzen(db);
  console.log("Demo-Daten angelegt:", r.betriebe);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
