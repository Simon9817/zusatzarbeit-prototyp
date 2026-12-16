import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { versionAnlegen, statusSetzen } from "@/lib/verarbeitung/bericht";
import { berechneDauer, heuteIso } from "@/lib/domain/zeit";
import { tageAddieren } from "@/lib/domain/woche";

/*
 * Erfundener Verlauf der letzten zwei Wochen, damit Baustellen, Stunden und
 * Übergabe in der Vorführung nicht leer sind. Alle Namen und Inhalte sind ausgedacht.
 */

type Eintrag = {
  tageZurueck: number;
  baustelle: string; // Bezeichnung
  monteur: string;
  art: "regie" | "tages";
  nachricht: string;
  taetigkeit: string;
  behinderung?: string;
  zeiten: { von: string; bis: string; pause?: number; name?: string }[];
  material: { bezeichnung: string; menge: number; einheit: string }[];
  status: "bestaetigt" | "unterschrieben" | "geprueft" | "uebergeben";
  unterschrift?: string;
  zusatz?: { titel: string; grund: string; freigabeVon: string };
};

export const VERLAUF: Record<"elektro" | "shk", Eintrag[]> = {
  elektro: [
    {
      tageZurueck: 9,
      baustelle: "Treppenhaus Gartenstraße 3",
      monteur: "Kevin Brandt",
      art: "tages",
      nachricht: "Tagesbericht Treppenhaus Bergmann: Leitungen für die neue Treppenhausbeleuchtung verlegt wie geplant, 7 bis 15:30, 30 Min Pause, 40 m NYM-J 3x1,5.",
      taetigkeit: "Leitungen für die neue Treppenhausbeleuchtung verlegt",
      zeiten: [{ von: "07:00", bis: "15:30", pause: 30 }],
      material: [{ bezeichnung: "NYM-J 3x1,5", menge: 40, einheit: "m" }],
      status: "uebergeben",
    },
    {
      tageZurueck: 8,
      baustelle: "Treppenhaus Gartenstraße 3",
      monteur: "Kevin Brandt",
      art: "tages",
      nachricht:
        "Tagesbericht Treppenhaus Bergmann: Schalterdosen gesetzt laut Auftrag, 7 bis 15 Uhr, 30 Min Pause. Behinderung: Maler war im 2. OG noch nicht fertig, dort konnte ich nicht arbeiten.",
      taetigkeit: "Schalterdosen im Treppenhaus gesetzt",
      behinderung: "Maler im 2. OG noch nicht fertig, dort konnte nicht gearbeitet werden",
      zeiten: [{ von: "07:00", bis: "15:00", pause: 30 }],
      material: [{ bezeichnung: "Abzweigdose AP", menge: 6, einheit: "Stück" }],
      status: "geprueft",
    },
    {
      tageZurueck: 6,
      baustelle: "Küche und Bad, Altbausanierung",
      monteur: "Tobias Wenzel",
      art: "regie",
      nachricht: "Bei Berger Steckdose im Bad nachgerüstet auf Kundenwunsch, 13 bis 14:30, 1 Schuko-Steckdose und 4 m NYM-J 3x1,5.",
      taetigkeit: "Zusätzliche Steckdose im Bad nachgerüstet (Kundenwunsch)",
      zeiten: [{ von: "13:00", bis: "14:30" }],
      material: [
        { bezeichnung: "Schuko-Steckdose UP", menge: 1, einheit: "Stück" },
        { bezeichnung: "NYM-J 3x1,5", menge: 4, einheit: "m" },
      ],
      status: "geprueft",
      unterschrift: "Petra Berger",
      zusatz: { titel: "Zusätzliche Steckdose im Bad", grund: "Kundenwunsch vor Ort", freigabeVon: "Petra Berger" },
    },
    {
      tageZurueck: 3,
      baustelle: "Praxisumbau Empfang",
      monteur: "Tobias Wenzel",
      art: "regie",
      nachricht: "Praxis Yilmaz: Netzwerkdose am Empfang versetzt, war nicht im Auftrag, 8 bis 10 Uhr, kein Material.",
      taetigkeit: "Netzwerkdose am Empfang versetzt",
      zeiten: [{ von: "08:00", bis: "10:00" }],
      material: [],
      status: "unterschrieben",
      unterschrift: "Dr. Elif Yilmaz",
    },
    {
      tageZurueck: 2,
      baustelle: "Küche und Bad, Altbausanierung",
      monteur: "Kevin Brandt",
      art: "tages",
      nachricht: "Tagesbericht Berger: Leitungen in der Küche verlegt laut Auftrag, 7 bis 15:30, 30 Min Pause, 25 m NYM-J 3x1,5 und 4 Abzweigdose AP.",
      taetigkeit: "Leitungen in der Küche verlegt",
      zeiten: [{ von: "07:00", bis: "15:30", pause: 30 }],
      material: [
        { bezeichnung: "NYM-J 3x1,5", menge: 25, einheit: "m" },
        { bezeichnung: "Abzweigdose AP", menge: 4, einheit: "Stück" },
      ],
      status: "bestaetigt",
    },
    {
      tageZurueck: 1,
      baustelle: "Praxisumbau Empfang",
      monteur: "Tobias Wenzel",
      art: "tages",
      nachricht: "Tagesbericht Praxis Yilmaz: Unterverteilung am Empfang verdrahtet wie geplant, 7:30 bis 16 Uhr, 30 Min Pause, kein Material.",
      taetigkeit: "Unterverteilung am Empfang verdrahtet",
      zeiten: [{ von: "07:30", bis: "16:00", pause: 30 }],
      material: [],
      status: "bestaetigt",
    },
  ],
  shk: [
    {
      tageZurueck: 7,
      baustelle: "Heizungstausch",
      monteur: "Jonas Petrov",
      art: "tages",
      nachricht:
        "Tagesbericht Kessler Heizungstausch: alten Kessel demontiert wie geplant, mit Lena, 7 bis 16 Uhr, 45 Min Pause. Behinderung: Strom im Heizraum war abgeschaltet, Elektriker kam erst um 10.",
      taetigkeit: "Alten Kessel demontiert",
      behinderung: "Strom im Heizraum abgeschaltet, Elektriker erst ab 10 Uhr vor Ort",
      zeiten: [
        { von: "07:00", bis: "16:00", pause: 45 },
        { von: "07:00", bis: "16:00", pause: 45, name: "Lena Hoffmann" },
      ],
      material: [],
      status: "geprueft",
    },
    {
      tageZurueck: 6,
      baustelle: "Heizungstausch",
      monteur: "Jonas Petrov",
      art: "regie",
      nachricht: "Bei Kessler zusätzlich Kugelhahn im Vorlauf getauscht, der alte war fest. 14 bis 15 Uhr, 2 Kugelhahn 3/4.",
      taetigkeit: "Zwei festsitzende Kugelhähne im Vorlauf getauscht",
      zeiten: [{ von: "14:00", bis: "15:00" }],
      material: [{ bezeichnung: "Kugelhahn 3/4\"", menge: 2, einheit: "Stück" }],
      status: "geprueft",
      unterschrift: "Frau Kessler",
      zusatz: { titel: "Kugelhähne im Vorlauf tauschen", grund: "Alte Kugelhähne fest, Anlage sonst nicht absperrbar", freigabeVon: "Frau Kessler" },
    },
    {
      tageZurueck: 2,
      baustelle: "Badsanierung",
      monteur: "Lena Hoffmann",
      art: "tages",
      nachricht: "Tagesbericht Neumann Bad: Vorwand gestellt und Abwasser angeschlossen laut Auftrag, 7:30 bis 15:30, 30 Min Pause.",
      taetigkeit: "Vorwand gestellt, Abwasser angeschlossen",
      zeiten: [{ von: "07:30", bis: "15:30", pause: 30 }],
      material: [],
      status: "bestaetigt",
    },
    {
      tageZurueck: 1,
      baustelle: "Heizungstausch",
      monteur: "Lena Hoffmann",
      art: "tages",
      nachricht: "Tagesbericht Kessler: Heizkreisverteiler montiert laut Auftrag, 7 bis 15:30, 30 Min Pause, 6 m Mehrschichtverbundrohr 16 mm.",
      taetigkeit: "Heizkreisverteiler montiert",
      zeiten: [{ von: "07:00", bis: "15:30", pause: 30 }],
      material: [{ bezeichnung: "Mehrschichtverbundrohr 16 mm", menge: 6, einheit: "m" }],
      status: "bestaetigt",
    },
  ],
};

/** Legt den Verlauf für einen frisch angelegten Demo-Betrieb an. */
export async function verlaufAnlegen(db: SupabaseClient, betriebId: string, art: "elektro" | "shk") {
  const heute = heuteIso();
  const { data: bs } = await db.from("baustellen").select("id, bezeichnung").eq("betrieb_id", betriebId);
  const { data: ma } = await db.from("mitarbeiter").select("id, name, telefon").eq("betrieb_id", betriebId);
  const baustelle = new Map((bs ?? []).map((b) => [b.bezeichnung as string, b.id as string]));
  const monteur = new Map((ma ?? []).map((m) => [m.name as string, m]));

  for (const [i, e] of VERLAUF[art].entries()) {
    let datum = tageAddieren(heute, -e.tageZurueck);
    const wt = new Date(`${datum}T12:00:00Z`).getUTCDay();
    if (wt === 0) datum = tageAddieren(datum, -2);
    if (wt === 6) datum = tageAddieren(datum, -1);
    const bid = baustelle.get(e.baustelle);
    const m = monteur.get(e.monteur);
    if (!bid || !m) throw new Error(`Demo-Verlauf: ${e.baustelle} oder ${e.monteur} fehlt`);
    const zeit = `${datum}T${String(15 + (i % 3)).padStart(2, "0")}:${String(10 + i).padStart(2, "0")}:00+01:00`;
    const akteur = `monteur:${m.id}`;

    const { data: n } = await db
      .from("nachrichten")
      .insert({ betrieb_id: betriebId, mitarbeiter_id: m.id, richtung: "eingang", kanal: "simulator", anbieter_id: `demo-verlauf-${betriebId}-${i}`, gegenstelle: m.telefon, typ: "text", text: e.nachricht, empfangen_am: zeit })
      .select("id")
      .single();
    await db.from("verarbeitung_jobs").insert({ betrieb_id: betriebId, nachricht_id: n!.id, gegenstelle: m.telefon, status: "fertig", versuche: 1, beendet_am: zeit });

    const { data: b } = await db
      .from("berichte")
      .insert({
        betrieb_id: betriebId,
        baustelle_id: bid,
        mitarbeiter_id: m.id,
        art: e.art,
        datum,
        taetigkeit: e.taetigkeit,
        taetigkeit_quelle_id: n!.id,
        behinderung: e.behinderung ?? null,
        behinderung_quelle_id: e.behinderung ? n!.id : null,
        material_keins: e.material.length === 0,
      })
      .select("id")
      .single();
    const berichtId = b!.id as string;
    await db.from("bericht_nachrichten").insert({ betrieb_id: betriebId, bericht_id: berichtId, nachricht_id: n!.id });
    await db.from("stunden").insert(
      e.zeiten.map((z) => {
        const kollege = z.name ? monteur.get(z.name) : undefined;
        const r = berechneDauer({ von: z.von, bis: z.bis, pauseMinuten: z.pause ?? null, dauerStunden: null });
        return {
          betrieb_id: betriebId,
          bericht_id: berichtId,
          mitarbeiter_id: (kollege ?? m).id,
          mitarbeiter_name: z.name ?? m.name,
          datum,
          von: z.von,
          bis: z.bis,
          pause_minuten: z.pause ?? null,
          dauer_minuten: r.ok ? r.dauerMinuten : 0,
          quelle_nachricht_id: n!.id,
          quelle_zitat: `${z.von.replace(":00", "")} bis ${z.bis.replace(":00", "")}`,
        };
      }),
    );
    if (e.material.length) {
      await db.from("material").insert(e.material.map((x) => ({ betrieb_id: betriebId, bericht_id: berichtId, ...x, quelle_nachricht_id: n!.id, quelle_zitat: x.bezeichnung })));
    }

    if (e.zusatz) {
      const { data: z } = await db
        .from("zusatzarbeiten")
        .insert({
          betrieb_id: betriebId,
          baustelle_id: bid,
          bericht_id: berichtId,
          mitarbeiter_id: m.id,
          titel: e.zusatz.titel,
          grund: e.zusatz.grund,
          status: e.status === "uebergeben" ? "uebergeben" : e.status === "geprueft" ? "abrechnungsbereit" : "unterschrieben",
          quelle_nachricht_id: n!.id,
          freigabe_angefragt_am: `${datum}T09:00:00+01:00`,
        })
        .select("id")
        .single();
      await db.from("freigaben").insert({
        betrieb_id: betriebId,
        zusatzarbeit_id: z!.id,
        entscheidung: "freigegeben",
        name: e.zusatz.freigabeVon,
        zeitpunkt_art: "vorher",
        inhalt_hash: "demo",
        entschieden_am: `${datum}T09:20:00+01:00`,
      });
    }

    const v = await versionAnlegen(db, betriebId, berichtId, akteur, "Vom Monteur bestätigt", "bestaetigt");
    if (e.unterschrift) {
      await db.from("unterschriften").insert({ betrieb_id: betriebId, bericht_id: berichtId, bericht_version: v.version, version_hash: v.hash, name: e.unterschrift, unterschrieben_am: zeit });
      await statusSetzen(db, betriebId, berichtId, "unterschrieben", "kunde");
    }
    if (e.status === "geprueft" || e.status === "uebergeben") await statusSetzen(db, betriebId, berichtId, "geprueft", "buero:demo");
    if (e.status === "uebergeben") await statusSetzen(db, betriebId, berichtId, "uebergeben", "buero:demo");
    await db.from("berichte").update({ aktualisiert_am: zeit }).eq("betrieb_id", betriebId).eq("id", berichtId);
  }
}
