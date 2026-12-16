/**
 * Freigabe, Kundenlinks und Unterschrift gegen die lokale Datenbank.
 * Prüft die fachlichen Regeln: Links nur einmal und nur gültig, Unterschrift
 * gilt für genau eine Version, "ohne vorherige Freigabe" bleibt dauerhaft.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "dotenv";
import sharp from "sharp";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demoZuruecksetzen } from "@/lib/seed/demo";

config({ path: ".env.local" });

let db: SupabaseClient;
let betrieb: string;
let baustelle: string;
let tobias: { id: string; telefon: string };

// Module erst nach dem Laden der Umgebung importieren.
const mod = async () => ({
  ...(await import("@/lib/verarbeitung/zusatz")),
  ...(await import("@/lib/verarbeitung/kundenlink")),
  ...(await import("@/lib/verarbeitung/unterschrift")),
  ...(await import("@/lib/verarbeitung/bericht")),
  ...(await import("@/lib/verarbeitung/fotos")),
});

async function nachricht(text: string) {
  const { data } = await db
    .from("nachrichten")
    .insert({ betrieb_id: betrieb, mitarbeiter_id: tobias.id, richtung: "eingang", kanal: "simulator", anbieter_id: `t-${crypto.randomUUID()}`, gegenstelle: tobias.telefon, typ: "text", text })
    .select("id")
    .single();
  return { id: data!.id as string, text };
}

async function png() {
  return new Uint8Array(
    await sharp({ create: { width: 300, height: 120, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
      .composite([{ input: Buffer.from('<svg width="300" height="120"><path d="M10 80 C 80 10, 150 110, 290 30" stroke="black" stroke-width="4" fill="none"/></svg>') }])
      .png()
      .toBuffer(),
  );
}

beforeAll(async () => {
  db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const ids = await demoZuruecksetzen(db);
  betrieb = ids.betriebe.elektro;
  const { data: bs } = await db.from("baustellen").select("id").eq("betrieb_id", betrieb).ilike("bezeichnung", "Küche%").single();
  baustelle = bs!.id;
  const { data: ma } = await db.from("mitarbeiter").select("id, telefon").eq("betrieb_id", betrieb).eq("name", "Tobias Wenzel").single();
  tobias = ma!;
});

describe("Freigabe einer Zusatzarbeit", () => {
  it("Link → Entscheidung genau einmal, Monteur wird informiert", async () => {
    const m = await mod();
    const n = await nachricht("Bei Berger muss die Unterverteilung erneuert werden. Ca. 4 Stunden.");
    const z = await m.zusatzEntwurfAnlegen(db, {
      betriebId: betrieb,
      baustelleId: baustelle,
      mitarbeiterId: tobias.id,
      zusatz: { titel: "Unterverteilung erneuern", grund: null, geschaetzte_stunden_genannt: 4, material_hinweis: null, schon_erledigt: false, zitat: "Bei Berger muss die Unterverteilung erneuert werden", unsicher: false },
      nachricht: n,
      fotos: [],
    });
    expect(z.geschaetzte_stunden).toBe(4);
    expect(z.stundensatz_cent).toBe(6800);

    const erster = await m.zurFreigabe(db, z, "test");
    const zweiter = await m.zurFreigabe(db, await m.ladeZusatz(db, betrieb, z.id), "test");
    expect((await m.linkAufloesen(db, erster.token)).zustand).toBe("widerrufen");
    const l = await m.linkAufloesen(db, zweiter.token);
    expect(l.zustand).toBe("gueltig");
    if (l.zustand !== "gueltig") return;

    const r = await m.freigabeEntscheiden(db, l.link, { entscheidung: "freigegeben", name: "Petra Berger", kommentar: null });
    expect(r).toEqual({ ok: true, zeitpunkt: "vorher" });
    const nochmal = await m.freigabeEntscheiden(db, l.link, { entscheidung: "abgelehnt", name: "Jemand", kommentar: null });
    expect(nochmal).toEqual({ ok: false, grund: "schon_entschieden" });
    expect((await m.ladeZusatz(db, betrieb, z.id)).status).toBe("freigegeben");

    const { data: f } = await db.from("freigaben").select("*").eq("zusatzarbeit_id", z.id);
    expect(f).toHaveLength(1);
    expect(f![0].inhalt_hash).toMatch(/^[0-9a-f]{64}$/);
    // Entscheidung ist unveränderlich
    const { error } = await db.from("freigaben").update({ name: "Anders" }).eq("id", f![0].id);
    expect(error).not.toBeNull();

    const { data: info } = await db.from("nachrichten").select("text").eq("mitarbeiter_id", tobias.id).eq("richtung", "ausgang").like("text", "Freigabe da:%");
    expect(info).toHaveLength(1);
  });

  it("unbekannte und abgelaufene Links werden abgewiesen", async () => {
    const m = await mod();
    expect((await m.linkAufloesen(db, "kurz")).zustand).toBe("unbekannt");
    expect((await m.linkAufloesen(db, "A".repeat(43))).zustand).toBe("unbekannt");
    const n = await nachricht("Bei Berger muss noch was gemacht werden");
    const z = await m.zusatzEntwurfAnlegen(db, {
      betriebId: betrieb, baustelleId: baustelle, mitarbeiterId: tobias.id, nachricht: n, fotos: [],
      zusatz: { titel: "Etwas", grund: null, geschaetzte_stunden_genannt: 9, material_hinweis: null, schon_erledigt: false, zitat: "muss noch was gemacht werden", unsicher: true },
    });
    // 9 Stunden steht nicht in der Nachricht → wird nicht übernommen
    expect(z.geschaetzte_stunden).toBeNull();
    const link = await m.zurFreigabe(db, z, "test");
    await db.from("kundenlinks").update({ gueltig_bis: new Date(Date.now() - 1000).toISOString() }).eq("id", link.id);
    expect((await m.linkAufloesen(db, link.token)).zustand).toBe("abgelaufen");
  });

  it("Arbeit ohne Freigabe wird dauerhaft markiert", async () => {
    const m = await mod();
    const n = await nachricht("Bei Berger Steckdose getauscht");
    const bericht = await m.entwurfAnlegen(db, betrieb, tobias.id, baustelle, "2026-12-16", "regie", n.id);
    await db.from("berichte").update({ taetigkeit: "Steckdose getauscht", taetigkeit_quelle_id: n.id, taetigkeit_zitat: "Steckdose getauscht" }).eq("id", bericht.id);
    await db.from("stunden").insert({ betrieb_id: betrieb, bericht_id: bericht.id, mitarbeiter_name: "Tobias Wenzel", datum: "2026-12-16", dauer_minuten: 60 });
    await m.versionAnlegen(db, betrieb, bericht.id, "test", "bestätigt", "bestaetigt");
    const z = await m.zusatzBeiBestaetigung(db, await m.ladeBericht(db, betrieb, bericht.id), "test");
    expect(z?.status).toBe("erledigt");
    expect(z?.ohne_vorherige_freigabe).toBe(true);
    const { error } = await db.from("zusatzarbeiten").update({ ohne_vorherige_freigabe: false }).eq("id", z!.id);
    expect(error?.message).toMatch(/nicht zurückgesetzt/);
  });
});

describe("Unterschrift je Berichtsversion", () => {
  it("gilt nur für die unterschriebene Version; Änderung verlangt neue Unterschrift", async () => {
    const m = await mod();
    const n = await nachricht("Bei Berger Lampe montiert, 2 Stunden");
    const bericht = await m.entwurfAnlegen(db, betrieb, tobias.id, baustelle, "2026-12-16", "regie", n.id);
    await db.from("berichte").update({ taetigkeit: "Lampe montiert" }).eq("id", bericht.id);
    await db.from("stunden").insert({ betrieb_id: betrieb, bericht_id: bericht.id, mitarbeiter_name: "Tobias Wenzel", datum: "2026-12-16", dauer_minuten: 120 });
    const v1 = await m.versionAnlegen(db, betrieb, bericht.id, "test", "bestätigt", "bestaetigt");
    await m.zusatzBeiBestaetigung(db, await m.ladeBericht(db, betrieb, bericht.id), "test");
    const link1 = await m.unterschriftLinkAnlegen(db, betrieb, bericht.id, "test");
    const l1 = await m.linkAufloesen(db, link1.token);
    if (l1.zustand !== "gueltig") throw new Error("Link ungültig");

    expect(await m.unterschreiben(db, l1.link, { name: "Petra Berger", bild: new Uint8Array([1, 2, 3]) })).toEqual({ ok: false, grund: "ungueltig" });
    expect(await m.unterschreiben(db, l1.link, { name: "Petra Berger", bild: await png() })).toEqual({ ok: true });
    expect(await m.unterschreiben(db, l1.link, { name: "Petra Berger", bild: await png() })).toEqual({ ok: false, grund: "schon_unterschrieben" });

    const { data: u } = await db.from("unterschriften").select("*").eq("bericht_id", bericht.id);
    expect(u).toHaveLength(1);
    expect(u![0].bericht_version).toBe(1);
    expect(u![0].version_hash).toBe(v1.hash);
    expect((await m.ladeBericht(db, betrieb, bericht.id)).status).toBe("unterschrieben");

    // Änderung nach Unterschrift → neue Version, Status zurück, alte Unterschrift bleibt
    await db.from("stunden").update({ dauer_minuten: 150 }).eq("bericht_id", bericht.id);
    const v2 = await m.versionAnlegen(db, betrieb, bericht.id, "test", "Korrektur", "bestaetigt");
    await m.nachAenderung(db, betrieb, bericht.id, "test");
    expect(v2.version).toBe(2);
    expect(v2.hash).not.toBe(v1.hash);
    expect((await m.linkAufloesen(db, link1.token)).zustand).toBe("widerrufen");
    const { data: zz } = await db.from("zusatzarbeiten").select("status").eq("bericht_id", bericht.id).single();
    expect(zz!.status).toBe("erledigt");

    // Der alte Link kann die neue Version nicht unterschreiben
    expect(await m.unterschreiben(db, l1.link, { name: "Petra Berger", bild: await png() })).toEqual({ ok: false, grund: "veraltet" });
    const link2 = await m.unterschriftLinkAnlegen(db, betrieb, bericht.id, "test");
    const l2 = await m.linkAufloesen(db, link2.token);
    if (l2.zustand !== "gueltig") throw new Error("Link ungültig");
    expect(l2.link.bericht_version).toBe(2);
    expect(await m.unterschreiben(db, l2.link, { name: "Petra Berger", bild: await png() })).toEqual({ ok: true });
    const { data: alle } = await db.from("unterschriften").select("bericht_version").eq("bericht_id", bericht.id).order("bericht_version");
    expect(alle!.map((x) => x.bericht_version)).toEqual([1, 2]);
  });
});

describe("Fotos", () => {
  it("entfernt GPS und andere Metadaten", async () => {
    const m = await mod();
    const mitGps = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#888" } })
      .withExif({ IFD0: { Make: "Testkamera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 18/1 0/1" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(mitGps).metadata()).exif).toBeDefined();
    const sauber = await m.fotoBereinigen(new Uint8Array(mitGps));
    const meta = await sharp(sauber).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe("jpeg");
  });
});
