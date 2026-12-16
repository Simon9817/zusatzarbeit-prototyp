import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";
import type { AbrechnungsPosten } from "./csv";

const STATUS_TEXT: Record<string, string> = {
  entwurf: "Entwurf",
  bestaetigt: "Bestätigt",
  unterschrieben: "Unterschrieben",
  geprueft: "Geprüft",
  uebergeben: "Übergeben",
};

const norm = (t: string) => t.toLocaleLowerCase("de-DE").replace(/\s+/g, " ").trim();

export type BaustellenGruppe = {
  baustelleId: string;
  kunde: string;
  kundeAnschrift: string | null;
  baustelle: string;
  adresse: string | null;
  auftragsnummer: string | null;
  posten: AbrechnungsPosten[];
};

/**
 * Lädt die Abrechnungsposten aus der jeweils letzten unveränderlichen Version
 * der Berichte (also genau dem, was bestätigt bzw. unterschrieben wurde).
 * Preise kommen aus Mitarbeiter-Sätzen und Materialliste; fehlt ein Preis, bleibt er leer.
 */
export async function abrechnungLaden(db: SupabaseClient, betriebId: string, berichtIds: string[]): Promise<BaustellenGruppe[]> {
  if (!berichtIds.length) return [];
  const [{ data: berichte }, { data: versionen }, { data: betrieb }, { data: ma }, { data: mat }, { data: zus }] = await Promise.all([
    db
      .from("berichte")
      .select("id, status, baustelle_id, baustellen(bezeichnung, adresse, auftragsnummer, kunden(name, anschrift))")
      .eq("betrieb_id", betriebId)
      .in("id", berichtIds),
    db.from("bericht_versionen").select("bericht_id, version, inhalt").eq("betrieb_id", betriebId).in("bericht_id", berichtIds).order("version", { ascending: false }),
    db.from("betriebe").select("stundensatz_cent").eq("id", betriebId).single(),
    db.from("mitarbeiter").select("name, personalnummer, stundensatz_cent").eq("betrieb_id", betriebId),
    db.from("materialliste").select("bezeichnung, einheit, preis_cent, artikelnummer").eq("betrieb_id", betriebId),
    db.from("zusatzarbeiten").select("id, bericht_id, titel, ohne_vorherige_freigabe, freigaben(entscheidung, zeitpunkt_art, name, entschieden_am)").eq("betrieb_id", betriebId).in("bericht_id", berichtIds),
  ]);

  const letzte = new Map<string, { version: number; inhalt: BerichtInhalt }>();
  for (const v of versionen ?? []) if (!letzte.has(v.bericht_id)) letzte.set(v.bericht_id, { version: v.version, inhalt: v.inhalt as BerichtInhalt });
  const personen = new Map((ma ?? []).map((m) => [norm(m.name), m]));
  const material = (mat ?? []) as { bezeichnung: string; einheit: string; preis_cent: number | null; artikelnummer: string | null }[];
  const zusatz = new Map(
    ((zus ?? []) as unknown as {
      bericht_id: string;
      titel: string;
      ohne_vorherige_freigabe: boolean;
      freigaben: { entscheidung: string; zeitpunkt_art: string; name: string; entschieden_am: string }[];
    }[]).map((z) => [z.bericht_id, z]),
  );

  const gruppen = new Map<string, BaustellenGruppe>();
  for (const b of (berichte ?? []) as unknown as {
    id: string;
    status: string;
    baustelle_id: string;
    baustellen: { bezeichnung: string; adresse: string | null; auftragsnummer: string | null; kunden: { name: string; anschrift: string | null } };
  }[]) {
    const v = letzte.get(b.id);
    if (!v) continue; // ohne bestätigte Version nichts abrechnen
    const i = v.inhalt;
    const g =
      gruppen.get(b.baustelle_id) ??
      ({
        baustelleId: b.baustelle_id,
        kunde: b.baustellen.kunden.name,
        kundeAnschrift: b.baustellen.kunden.anschrift,
        baustelle: b.baustellen.bezeichnung,
        adresse: b.baustellen.adresse,
        auftragsnummer: b.baustellen.auftragsnummer,
        posten: [],
      } satisfies BaustellenGruppe);
    const z = zusatz.get(b.id);
    const f = z?.freigaben.find((x) => x.entscheidung === "freigegeben");
    const freigabe = z ? (f ? `${f.zeitpunkt_art === "vorher" ? "vorher" : "nachträglich"} freigegeben von ${f.name}` : "ohne Freigabe") : null;
    const basis = {
      datum: i.datum,
      kunde: g.kunde,
      baustelle: g.baustelle,
      auftragsnummer: g.auftragsnummer,
      berichtsart: i.art === "tages" ? "Tagesbericht" : "Regiebericht",
      berichtId: b.id,
      version: v.version,
      status: STATUS_TEXT[b.status] ?? b.status,
      zusatzarbeit: z?.titel ?? null,
      freigabe,
      taetigkeit: i.taetigkeit,
    };
    for (const s of i.stunden) {
      const p = s.name ? personen.get(norm(s.name)) : undefined;
      const satz = p?.stundensatz_cent ?? betrieb?.stundensatz_cent ?? null;
      g.posten.push({
        ...basis,
        typ: "Stunden",
        mitarbeiter: s.name,
        personalnummer: p?.personalnummer ?? null,
        von: s.von,
        bis: s.bis,
        pause: s.pause_minuten,
        minuten: s.dauer_minuten,
        einzelCent: satz,
        betragCent: satz === null ? null : Math.round((satz * s.dauer_minuten) / 60),
      });
    }
    for (const m of i.material) {
      const treffer =
        material.find((x) => norm(x.bezeichnung) === norm(m.bezeichnung) && (!m.einheit || norm(x.einheit) === norm(m.einheit))) ??
        material.find((x) => norm(x.bezeichnung) === norm(m.bezeichnung));
      const preis = treffer?.preis_cent ?? null;
      g.posten.push({
        ...basis,
        typ: "Material",
        material: m.bezeichnung,
        artikelnummer: treffer?.artikelnummer ?? null,
        menge: m.menge,
        einheit: m.einheit,
        einzelCent: preis,
        betragCent: preis === null || m.menge === null ? null : Math.round(preis * m.menge),
      });
    }
    gruppen.set(b.baustelle_id, g);
  }
  for (const g of gruppen.values()) g.posten.sort((a, b) => a.datum.localeCompare(b.datum) || a.berichtId.localeCompare(b.berichtId) || (a.typ === b.typ ? 0 : a.typ === "Stunden" ? -1 : 1));
  return [...gruppen.values()].sort((a, b) => a.kunde.localeCompare(b.kunde, "de"));
}
