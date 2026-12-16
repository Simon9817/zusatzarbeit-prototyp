import type { SupabaseClient } from "@supabase/supabase-js";
import { verlaufAnlegen } from "./verlauf";
import { betriebsDateienEntfernen } from "@/lib/buero/speicher";

/**
 * Erfundene Demo-Daten. Keine echten Personen oder Firmen.
 * Zugangsdaten gelten nur für die lokale Entwicklung und den Demo-Modus.
 */
export const DEMO = {
  elektro: {
    betrieb: {
      name: "Elektro Krämer GmbH",
      gewerk: "elektro",
      anschrift: "Werkstattweg 4, 34117 Kassel",
      telefon: "0561 000 000",
      email: "info@elektro-kraemer.test",
      stundensatz_cent: 6800,
    },
    login: { email: "buero@elektro-kraemer.test", passwort: "Demo-Elektro-2026!", name: "Sandra Krämer", rolle: "chef" },
    mitarbeiter: [
      { name: "Tobias Wenzel", telefon: "+4915100000001", stundensatz_cent: 6800, personalnummer: "101" },
      { name: "Kevin Brandt", telefon: "+4915100000002", stundensatz_cent: 5800, personalnummer: "102" },
    ],
    kunden: [
      {
        name: "Familie Berger",
        ansprechpartner: "Petra Berger",
        telefon: "0561 000 101",
        anschrift: "Lindenweg 12, 34119 Kassel",
        baustellen: [
          { bezeichnung: "Küche und Bad, Altbausanierung", adresse: "Lindenweg 12, 34119 Kassel", suchbegriffe: ["Berger", "Lindenweg"] },
        ],
      },
      {
        name: "Bergmann Immobilien",
        ansprechpartner: "Herr Bergmann",
        telefon: "0561 000 102",
        anschrift: "Gartenstraße 3, 34125 Kassel",
        baustellen: [
          { bezeichnung: "Treppenhaus Gartenstraße 3", adresse: "Gartenstraße 3, 34125 Kassel", suchbegriffe: ["Bergmann", "Gartenstraße", "Treppenhaus"], auftragsnummer: "E-26-031" },
          { bezeichnung: "Wohnung 2. OG links, Gartenstraße 3", adresse: "Gartenstraße 3, 34125 Kassel", suchbegriffe: ["Bergmann", "Gartenstraße"] },
        ],
      },
      {
        name: "Praxis Dr. Yilmaz",
        ansprechpartner: "Dr. Elif Yilmaz",
        telefon: "0561 000 103",
        anschrift: "Kölnische Straße 40, 34117 Kassel",
        baustellen: [{ bezeichnung: "Praxisumbau Empfang", adresse: "Kölnische Straße 40, 34117 Kassel", suchbegriffe: ["Praxis", "Yilmaz"] }],
      },
    ],
    materialliste: [
      { bezeichnung: "NYM-J 3x1,5", einheit: "m", preis_cent: 95 },
      { bezeichnung: "NYM-J 5x2,5", einheit: "m", preis_cent: 210 },
      { bezeichnung: "Abzweigdose AP", einheit: "Stück", preis_cent: 390 },
      { bezeichnung: "Schuko-Steckdose UP", einheit: "Stück", preis_cent: 650 },
      { bezeichnung: "LS-Schalter B16", einheit: "Stück", preis_cent: 890 },
      { bezeichnung: "FI-Schutzschalter 40A 30mA", einheit: "Stück", preis_cent: 4200 },
    ],
  },
  shk: {
    betrieb: {
      name: "Haustechnik Sommer",
      gewerk: "shk",
      anschrift: "Am Bahnhof 9, 37073 Göttingen",
      telefon: "0551 000 000",
      email: "info@sommer-haustechnik.test",
      stundensatz_cent: 7200,
    },
    login: { email: "buero@sommer-haustechnik.test", passwort: "Demo-SHK-2026!", name: "Martin Sommer", rolle: "chef" },
    mitarbeiter: [
      { name: "Jonas Petrov", telefon: "+4915100000011", stundensatz_cent: 7200, personalnummer: "201" },
      { name: "Lena Hoffmann", telefon: "+4915100000012", stundensatz_cent: 6200, personalnummer: "202" },
    ],
    kunden: [
      {
        name: "Familie Neumann",
        ansprechpartner: "Klaus Neumann",
        telefon: "0551 000 201",
        anschrift: "Am Hang 7, 37077 Göttingen",
        baustellen: [{ bezeichnung: "Badsanierung", adresse: "Am Hang 7, 37077 Göttingen", suchbegriffe: ["Neumann", "Am Hang", "Bad"], auftragsnummer: "A-2026-112" }],
      },
      {
        name: "Wohnbau Kessler",
        ansprechpartner: "Frau Kessler",
        telefon: "0551 000 202",
        anschrift: "Ahornweg 2, 37075 Göttingen",
        baustellen: [{ bezeichnung: "Heizungstausch", adresse: "Ahornweg 2, 37075 Göttingen", suchbegriffe: ["Kessler", "Ahornweg", "Heizung"], auftragsnummer: "A-2026-118" }],
      },
    ],
    materialliste: [
      { bezeichnung: "Kupferrohr 15 mm", einheit: "m", preis_cent: 1150 },
      { bezeichnung: "Pressfitting Bogen 15 mm", einheit: "Stück", preis_cent: 480 },
      { bezeichnung: "Eckventil 1/2\"", einheit: "Stück", preis_cent: 1290 },
      { bezeichnung: "Kugelhahn 3/4\"", einheit: "Stück", preis_cent: 1890 },
      { bezeichnung: "Mehrschichtverbundrohr 16 mm", einheit: "m", preis_cent: 420 },
      { bezeichnung: "Pressfitting Kupplung 15 mm", einheit: "Stück", preis_cent: 390 },
      { bezeichnung: "Rohrschelle 15 mm", einheit: "Stück", preis_cent: 85 },
    ],
  },
} as const;

type Ergebnis = { betriebe: Record<"elektro" | "shk", string> };

/** Löscht die Demo-Betriebe vollständig und legt sie neu an. */
export async function demoZuruecksetzen(
  db: SupabaseClient,
  optionen: { verlauf?: boolean; nur?: "elektro" | "shk" } = {},
): Promise<Ergebnis> {
  const ids = {} as Record<"elektro" | "shk", string>;
  for (const schluessel of optionen.nur ? [optionen.nur] : (["elektro", "shk"] as const)) {
    const d: (typeof DEMO)["elektro"] | (typeof DEMO)["shk"] = DEMO[schluessel];
    const { data: alt } = await db.from("betriebe").select("id").eq("name", d.betrieb.name);
    for (const a of alt ?? []) {
      await betriebsDateienEntfernen(db, a.id);
      const { error } = await db.rpc("betrieb_loeschen", { p_betrieb_id: a.id });
      if (error) throw new Error(`Demo-Betrieb konnte nicht gelöscht werden: ${error.message}`);
    }

    const { data: betrieb, error: be } = await db.from("betriebe").insert({ ...d.betrieb }).select("id").single();
    if (be || !betrieb) throw new Error(`Betrieb anlegen fehlgeschlagen: ${be?.message}`);
    ids[schluessel] = betrieb.id;

    // Login anlegen oder wiederverwenden
    const { data: liste } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    let userId = liste?.users.find((u) => u.email === d.login.email)?.id;
    if (!userId) {
      const { data: neu, error } = await db.auth.admin.createUser({
        email: d.login.email,
        password: d.login.passwort,
        email_confirm: true,
      });
      if (error || !neu.user) throw new Error(`Login anlegen fehlgeschlagen: ${error?.message}`);
      userId = neu.user.id;
    }
    await db.from("nutzer").upsert({ id: userId, betrieb_id: betrieb.id, name: d.login.name, rolle: d.login.rolle });

    await db.from("mitarbeiter").insert(d.mitarbeiter.map((m) => ({ ...m, betrieb_id: betrieb.id })));
    await db.from("materialliste").insert(d.materialliste.map((m) => ({ ...m, betrieb_id: betrieb.id })));
    for (const k of d.kunden) {
      const { baustellen, ...kunde } = k;
      const { data: kd } = await db.from("kunden").insert({ ...kunde, betrieb_id: betrieb.id }).select("id").single();
      await db
        .from("baustellen")
        .insert(baustellen.map((b) => ({ ...b, suchbegriffe: [...b.suchbegriffe], kunde_id: kd!.id, betrieb_id: betrieb.id })));
    }
    // Erfundener Verlauf der letzten zwei Wochen (für die Vorführung)
    if (optionen.verlauf !== false) await verlaufAnlegen(db, betrieb.id, schluessel);
  }
  return { betriebe: ids };
}
