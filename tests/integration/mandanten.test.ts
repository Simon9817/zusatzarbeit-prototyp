/**
 * Beweist die Trennung der Betriebe über Row Level Security.
 * Läuft gegen die lokale Supabase-Datenbank mit den Demo-Daten.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demoZuruecksetzen, DEMO } from "@/lib/seed/demo";

config({ path: ".env.local" });
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SECRET = process.env.SUPABASE_SECRET_KEY!;

const TABELLEN = [
  "betriebe", "nutzer", "mitarbeiter", "kunden", "baustellen", "materialliste", "nachrichten", "medien",
  "verarbeitung_jobs", "gespraeche", "berichte", "bericht_nachrichten", "bericht_versionen", "zusatzarbeiten",
  "freigaben", "stunden", "material", "unterschriften", "kundenlinks", "exporte", "ereignisse",
] as const;

let admin: SupabaseClient;
let a: SupabaseClient; // Elektro
let b: SupabaseClient; // SHK
let ids: { elektro: string; shk: string };

async function anmelden(email: string, passwort: string) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: passwort });
  if (error) throw error;
  return c;
}

/** Legt für einen Betrieb in jeder Tabelle mindestens eine Zeile an. */
async function datenAnlegen(betriebId: string) {
  const { data: ma } = await admin.from("mitarbeiter").select("id, telefon").eq("betrieb_id", betriebId).limit(1).single();
  const { data: bs } = await admin.from("baustellen").select("id").eq("betrieb_id", betriebId).limit(1).single();
  const { data: n } = await admin
    .from("nachrichten")
    .insert({ betrieb_id: betriebId, mitarbeiter_id: ma!.id, richtung: "eingang", kanal: "simulator", anbieter_id: `test-${betriebId}`, gegenstelle: ma!.telefon, typ: "text", text: "Test" })
    .select("id").single();
  await admin.from("verarbeitung_jobs").insert({ betrieb_id: betriebId, nachricht_id: n!.id, gegenstelle: ma!.telefon, status: "fertig" });
  await admin.from("medien").insert({ betrieb_id: betriebId, nachricht_id: n!.id, art: "foto", speicher_pfad: `${betriebId}/x.jpg`, mime: "image/jpeg" });
  await admin.from("gespraeche").insert({ betrieb_id: betriebId, mitarbeiter_id: ma!.id });
  const { data: br } = await admin.from("berichte").insert({ betrieb_id: betriebId, baustelle_id: bs!.id, mitarbeiter_id: ma!.id, art: "regie", datum: "2026-12-16", status: "bestaetigt", version: 1 }).select("id").single();
  await admin.from("bericht_nachrichten").insert({ betrieb_id: betriebId, bericht_id: br!.id, nachricht_id: n!.id });
  await admin.from("bericht_versionen").insert({ betrieb_id: betriebId, bericht_id: br!.id, version: 1, inhalt: {}, hash: "x", erstellt_von: "test", grund: "test" });
  await admin.from("stunden").insert({ betrieb_id: betriebId, bericht_id: br!.id, datum: "2026-12-16", dauer_minuten: 60 });
  await admin.from("material").insert({ betrieb_id: betriebId, bericht_id: br!.id, bezeichnung: "Test", menge: 1 });
  await admin.from("unterschriften").insert({ betrieb_id: betriebId, bericht_id: br!.id, bericht_version: 1, version_hash: "x", name: "Test" });
  const { data: z } = await admin.from("zusatzarbeiten").insert({ betrieb_id: betriebId, baustelle_id: bs!.id, titel: "Test" }).select("id").single();
  await admin.from("freigaben").insert({ betrieb_id: betriebId, zusatzarbeit_id: z!.id, entscheidung: "freigegeben", name: "Test", zeitpunkt_art: "vorher", inhalt_hash: "x" });
  await admin.from("kundenlinks").insert({ betrieb_id: betriebId, token_hash: `h-${betriebId}`, zweck: "freigabe", zusatzarbeit_id: z!.id, gueltig_bis: "2030-01-01" });
  await admin.from("exporte").insert({ betrieb_id: betriebId, art: "csv", bericht_ids: [br!.id] });
  await admin.from("ereignisse").insert({ betrieb_id: betriebId, art: "test", objekt_typ: "bericht", objekt_id: br!.id, akteur: "test" });
}

beforeAll(async () => {
  admin = createClient(URL, SECRET, { auth: { persistSession: false } });
  ids = (await demoZuruecksetzen(admin)).betriebe;
  await datenAnlegen(ids.elektro);
  await datenAnlegen(ids.shk);
  a = await anmelden(DEMO.elektro.login.email, DEMO.elektro.login.passwort);
  b = await anmelden(DEMO.shk.login.email, DEMO.shk.login.passwort);
});

describe("Betrieb A sieht nichts von Betrieb B", () => {
  it.each(TABELLEN)("Tabelle %s", async (tabelle) => {
    const spalte = tabelle === "betriebe" ? "id" : "betrieb_id";
    const vonA = await a.from(tabelle).select(spalte);
    const vonB = await b.from(tabelle).select(spalte);
    expect(vonA.error).toBeNull();
    expect(vonB.error).toBeNull();
    const zeilenA = (vonA.data ?? []) as unknown as Record<string, string>[];
    const zeilenB = (vonB.data ?? []) as unknown as Record<string, string>[];
    expect(zeilenA.length).toBeGreaterThan(0);
    expect(zeilenB.length).toBeGreaterThan(0);
    expect(zeilenA.every((z) => z[spalte] === ids.elektro)).toBe(true);
    expect(zeilenB.every((z) => z[spalte] === ids.shk)).toBe(true);
  });

  it("kann keine Daten in fremden Betrieb schreiben", async () => {
    const { data: bs } = await admin.from("baustellen").select("id").eq("betrieb_id", ids.shk).limit(1).single();
    const r = await a.from("berichte").insert({ betrieb_id: ids.shk, baustelle_id: bs!.id, art: "regie", datum: "2026-12-16" });
    expect(r.error).not.toBeNull();
  });

  it("kann fremde Daten nicht ändern oder löschen", async () => {
    const upd = await a.from("kunden").update({ name: "gehackt" }).eq("betrieb_id", ids.shk).select("id");
    expect(upd.data ?? []).toHaveLength(0);
    const del = await a.from("baustellen").delete().eq("betrieb_id", ids.shk).select("id");
    expect(del.data ?? []).toHaveLength(0);
    const { count } = await admin.from("baustellen").select("id", { count: "exact", head: true }).eq("betrieb_id", ids.shk);
    expect(count).toBeGreaterThan(0);
  });

  it("ohne Anmeldung sieht man nichts", async () => {
    const anon = createClient(URL, ANON, { auth: { persistSession: false } });
    for (const t of ["berichte", "nachrichten", "kunden"]) {
      const r = await anon.from(t).select("id");
      expect(r.data ?? []).toHaveLength(0);
    }
  });

  it("kann fremden Kunden nicht über die Löschfunktion löschen", async () => {
    const { data: k } = await admin.from("kunden").select("id").eq("betrieb_id", ids.shk).limit(1).single();
    const r = await a.rpc("kunde_loeschen", { p_kunde_id: k!.id });
    expect(r.error).not.toBeNull();
  });

  it("Service-Funktionen sind für Büro-Nutzer gesperrt", async () => {
    expect((await a.rpc("naechsten_job_holen")).error).not.toBeNull();
    expect((await a.rpc("betrieb_loeschen", { p_betrieb_id: ids.shk })).error).not.toBeNull();
  });
});

describe("Unveränderlichkeit", () => {
  it("Originalnachrichten lassen sich nicht ändern", async () => {
    const { data: n } = await admin.from("nachrichten").select("id").eq("betrieb_id", ids.elektro).limit(1).single();
    const r = await admin.from("nachrichten").update({ text: "geändert" }).eq("id", n!.id);
    expect(r.error?.message).toMatch(/unveränderlich/);
  });
  it("Berichtsversionen lassen sich nicht ändern", async () => {
    const { data: v } = await admin.from("bericht_versionen").select("id").eq("betrieb_id", ids.elektro).limit(1).single();
    const r = await admin.from("bericht_versionen").update({ hash: "y" }).eq("id", v!.id);
    expect(r.error?.message).toMatch(/unveränderlich/);
  });
});
