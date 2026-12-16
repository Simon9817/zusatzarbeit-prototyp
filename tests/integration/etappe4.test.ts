/**
 * Etappe 4 gegen die lokale Datenbank: Chat-Befehle, Tagesbericht mit Behinderung,
 * Export und Löschen je Baustelle. Läuft im Beispielmodus (ohne echte KI).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demoZuruecksetzen } from "@/lib/seed/demo";

config({ path: ".env.local" });

let db: SupabaseClient;
let betrieb: string;
const KEVIN = "+4915100000002";
let zaehler = 0;

async function schreibe(text: string, von = KEVIN): Promise<string> {
  const { nachrichtAnnehmen } = await import("@/lib/verarbeitung/eingang");
  const { auftraegeAbarbeiten } = await import("@/lib/verarbeitung/worker");
  const r = await nachrichtAnnehmen(db, { kanal: "simulator", anbieterId: `e4-${Date.now()}-${++zaehler}`, von, typ: "text", text });
  expect(r.status).toBe("angenommen");
  await auftraegeAbarbeiten(db);
  const { data } = await db
    .from("nachrichten")
    .select("text")
    .eq("richtung", "ausgang")
    .eq("gegenstelle", von)
    .order("empfangen_am", { ascending: false })
    .limit(1)
    .single();
  return data!.text as string;
}

beforeAll(async () => {
  db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  betrieb = (await demoZuruecksetzen(db)).betriebe.elektro;
});

describe("Chat: Tagesbericht und Befehle", () => {
  it("Tagesbericht mit Behinderung wird als Tagesbericht erkannt", async () => {
    const a = await schreibe(
      "Tagesbericht Treppenhaus Bergmann: Leuchten im EG montiert laut Auftrag, 7 bis 15:30, 30 Min Pause, kein Material. Behinderung: Gerüst im 2. OG war noch nicht abgebaut.",
    );
    expect(a).toMatch(/Stimmt alles/);
    const { data: b } = await db.from("berichte").select("art, behinderung, status").eq("betrieb_id", betrieb).eq("status", "entwurf").single();
    expect(b!.art).toBe("tages");
    expect(b!.behinderung).toMatch(/Gerüst/);
    expect(await schreibe("ja")).toMatch(/Gespeichert/);
  });

  it("„Zeig mir heute“ listet den Bericht", async () => {
    expect(await schreibe("zeig mir heute")).toMatch(/Heute:[\s\S]*Treppenhaus/);
  });

  it("„Letzten Eintrag ändern“ zeigt ihn und übernimmt die Änderung als neue Version", async () => {
    const a = await schreibe("letzten Eintrag ändern");
    expect(a).toMatch(/Dein letzter Eintrag/);
    expect(a).toMatch(/Was soll ich ändern/);
    const b = await schreibe("es war bis 16 Uhr");
    expect(b).toMatch(/Version 2/);
    const { data } = await db.from("stunden").select("bis, berichte!inner(art)").eq("betrieb_id", betrieb).eq("berichte.art", "tages").eq("datum", new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }));
    expect(data!.some((s) => (s.bis as string).startsWith("16:00"))).toBe(true);
  });

  it("„nein“ nach „Letzten Eintrag ändern“ lässt alles, wie es ist", async () => {
    await schreibe("letzten Eintrag ändern");
    expect(await schreibe("nein")).toMatch(/bleibt, wie er ist/);
  });
});

describe("SHK-Fälle", () => {
  const JONAS = "+4915100000011";
  it("Rohrschaden ohne Kunde: Regiebericht, als nachträglich markiert", async () => {
    const a = await schreibe(
      "Notfall bei Kessler: Rohrbruch an der Heizungsleitung im Keller, sofort abgesperrt und repariert, Kunde war nicht da. 10 bis 11:30, 1 Pressfitting Kupplung 15 mm und 1 m Kupferrohr 15 mm.",
      JONAS,
    );
    expect(a).toMatch(/Kessler/);
    expect(a).toMatch(/Stimmt alles/);
    const b = await schreibe("ja", JONAS);
    expect(b).toMatch(/Gespeichert/);
  });
  it("Tagesbericht mit Behinderung und Kollegin", async () => {
    const a = await schreibe(
      "Tagesbericht Kessler Heizungstausch: neuen Kessel gesetzt wie geplant, mit Lena, 7 bis 16 Uhr, 45 Min Pause, kein Material. Behinderung: Schornsteinfeger kam nicht zum Termin.",
      JONAS,
    );
    expect(a).toMatch(/Behinderung: Schornsteinfeger/);
    expect(a).toMatch(/Lena/);
  });
});

describe("Export", () => {
  it("CSV und Rechnungsentwurf aus den geprüften Berichten", async () => {
    const { abrechnungLaden } = await import("@/lib/export/daten");
    const { abrechnungCsv } = await import("@/lib/export/csv");
    const { positionen } = await import("@/lib/pdf/rechnungsentwurf");
    const { data: ids } = await db.from("berichte").select("id").eq("betrieb_id", betrieb).eq("status", "geprueft");
    const gruppen = await abrechnungLaden(db, betrieb, ids!.map((x) => x.id));
    expect(gruppen.length).toBe(2);
    const text = abrechnungCsv(gruppen.flatMap((g) => g.posten));
    expect(text.startsWith("﻿Typ;Datum;Kunde")).toBe(true);
    expect(text).toContain("Schuko-Steckdose UP");
    expect(text).toContain(";6,50;6,50;"); // Einzelpreis und Betrag der Steckdose
    expect(text).toContain("vorher freigegeben von Petra Berger");
    const berger = gruppen.find((g) => g.kunde === "Familie Berger")!;
    const pos = positionen(berger);
    // 1,5 Std. × 68 € = 102 €, Steckdose 6,50 €, 4 m Kabel × 0,95 € = 3,80 €
    expect(pos.reduce((a, p) => a + (p.betragCent ?? 0), 0)).toBe(10200 + 650 + 380);
  });
});

describe("Löschen je Baustelle", () => {
  it("entfernt Berichte, Nachrichten und Versionen der Baustelle, andere bleiben", async () => {
    const { data: bs } = await db.from("baustellen").select("id").eq("betrieb_id", betrieb).eq("bezeichnung", "Treppenhaus Gartenstraße 3").single();
    const { data: vorher } = await db.from("berichte").select("id").eq("betrieb_id", betrieb).eq("baustelle_id", bs!.id);
    expect(vorher!.length).toBeGreaterThan(0);
    const { count: andereVorher } = await db.from("berichte").select("id", { count: "exact", head: true }).eq("betrieb_id", betrieb).neq("baustelle_id", bs!.id);
    // Als Büro-Nutzer anmelden: Die Funktion prüft den Betrieb der Sitzung.
    const nutzer = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const { DEMO } = await import("@/lib/seed/demo");
    await nutzer.auth.signInWithPassword({ email: DEMO.elektro.login.email, password: DEMO.elektro.login.passwort });
    const { error } = await nutzer.rpc("baustelle_loeschen", { p_baustelle_id: bs!.id });
    expect(error).toBeNull();
    const ids = vorher!.map((b) => b.id);
    expect((await db.from("berichte").select("id").in("id", ids)).data).toEqual([]);
    expect((await db.from("bericht_versionen").select("id").in("bericht_id", ids)).data).toEqual([]);
    expect((await db.from("bericht_nachrichten").select("nachricht_id").in("bericht_id", ids)).data).toEqual([]);
    const { count: andereNachher } = await db.from("berichte").select("id", { count: "exact", head: true }).eq("betrieb_id", betrieb);
    expect(andereNachher).toBe(andereVorher);
  });
});
