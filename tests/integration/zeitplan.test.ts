/**
 * Minuten-Job: Einmal-Codes, Weckruf-Route und Frist für Freigaben.
 * Läuft gegen die lokale Datenbank im Beispielmodus.
 */
import { createHash, randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demoZuruecksetzen } from "@/lib/seed/demo";

config({ path: ".env.local" });

let db: SupabaseClient;
let betrieb: string;
const TOBIAS = "+4915100000001";
let zaehler = 0;

async function schreibe(text: string) {
  const { nachrichtAnnehmen } = await import("@/lib/verarbeitung/eingang");
  const { auftraegeAbarbeiten } = await import("@/lib/verarbeitung/worker");
  await nachrichtAnnehmen(db, { kanal: "simulator", anbieterId: `zp-${Date.now()}-${++zaehler}`, von: TOBIAS, typ: "text", text });
  await auftraegeAbarbeiten(db);
}

async function neuerCode() {
  const code = randomBytes(24).toString("hex");
  await db.from("weckrufe").insert({ code_hash: createHash("sha256").update(code).digest("hex") });
  return code;
}

beforeAll(async () => {
  db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  betrieb = (await demoZuruecksetzen(db, { nur: "elektro" })).betriebe.elektro;
});

describe("Weckruf", () => {
  it("nimmt einen Code genau einmal an", async () => {
    const { POST } = await import("@/app/api/verarbeitung/weckruf/route");
    const code = await neuerCode();
    const anfrage = () => new Request("http://x/api/verarbeitung/weckruf", { method: "POST", body: JSON.stringify({ code }) });
    const erste = await POST(anfrage());
    expect(erste.status).toBe(200);
    expect(await erste.json()).toMatchObject({ verarbeitet: expect.any(Number), keineAntwort: expect.any(Number) });
    expect((await POST(anfrage())).status).toBe(401);
  });

  it("lehnt erfundene und ungültige Codes ab", async () => {
    const { POST } = await import("@/app/api/verarbeitung/weckruf/route");
    const r1 = await POST(new Request("http://x", { method: "POST", body: JSON.stringify({ code: "a".repeat(48) }) }));
    const r2 = await POST(new Request("http://x", { method: "POST", body: "kein json" }));
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
  });

  it("angemeldete Nutzer kommen nicht an die Zeitplan-Tabellen", async () => {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const { error } = await anon.from("weckrufe").insert({ code_hash: "x" });
    expect(error).not.toBeNull();
    const { data } = await anon.from("system_einstellungen").select("*");
    expect(data ?? []).toEqual([]);
  });
});

describe("Frist für Freigaben", () => {
  it("setzt eine alte offene Freigabe auf „keine Antwort“ und informiert den Monteur", async () => {
    const { fristenPruefen } = await import("@/lib/verarbeitung/fristen");
    await schreibe("Bei Berger muss die Steckdose im Flur erneuert werden, Gehäuse gebrochen. Dauert ca. 1 Stunde.");
    await schreibe("ja");
    const { data: z } = await db.from("zusatzarbeiten").select("id, status").eq("betrieb_id", betrieb).eq("status", "beim_kunden").order("erstellt_am", { ascending: false }).limit(1).single();
    expect(z).toBeTruthy();

    // Noch nicht fällig
    expect(await fristenPruefen(db)).toBe(0);

    await db.from("zusatzarbeiten").update({ freigabe_angefragt_am: new Date(Date.now() - 5 * 3_600_000).toISOString() }).eq("id", z!.id);
    expect(await fristenPruefen(db)).toBe(1);
    const { data: neu } = await db.from("zusatzarbeiten").select("status").eq("id", z!.id).single();
    expect(neu!.status).toBe("keine_antwort");
    const { data: msg } = await db.from("nachrichten").select("text").eq("gegenstelle", TOBIAS).eq("richtung", "ausgang").order("empfangen_am", { ascending: false }).limit(1).single();
    expect(msg!.text).toMatch(/noch nicht entschieden/);

    // Frist 0 = aus
    await db.from("betriebe").update({ freigabe_frist_stunden: 0 }).eq("id", betrieb);
    expect(await fristenPruefen(db)).toBe(0);
    await db.from("betriebe").update({ freigabe_frist_stunden: 4 }).eq("id", betrieb);
  });
});
