import { describe, expect, it } from "vitest";
import { bewerten } from "@/lib/eval/bewerten";
import { TESTSATZ } from "@/lib/eval/testsatz";
import type { KiAuswertung } from "@/lib/ki/schema";

const fall = TESTSATZ.find((f) => f.id === "E01")!;
const vorgang = (over: Partial<KiAuswertung["vorgaenge"][number]> = {}): KiAuswertung["vorgaenge"][number] => ({
  baustelle_hinweis: "Berger",
  baustelle_kandidaten: ["e-berger"],
  art: "regie",
  taetigkeit: { text: "Unterverteilung erneuert", zitat: "Unterverteilung im Keller erneuert", unsicher: false },
  stunden: [{ person: null, von: "08:00", bis: "12:00", dauer_stunden_genannt: null, pause_minuten_genannt: null, zitat: "8 bis 12 Uhr", unsicher: false }],
  material: [
    { bezeichnung: "FI-Schutzschalter 40A", menge: 1, einheit: "Stück", zitat: "1 FI-Schutzschalter 40A", unsicher: false },
    { bezeichnung: "LS-Schalter B16", menge: 6, einheit: "Stück", zitat: "6 LS-Schalter B16", unsicher: false },
  ],
  kein_material: false,
  zusatzarbeit: null,
  behinderung: null,
  ...over,
});

describe("Testsatz", () => {
  it("hat 30 Nachrichten mit eindeutigen Kennungen", () => {
    expect(TESTSATZ).toHaveLength(30);
    expect(new Set(TESTSATZ.map((f) => f.id)).size).toBe(30);
  });

  it("zählt eine richtige Auswertung als fehlerfrei", () => {
    const r = bewerten(fall, { absicht: "bericht", vorgaenge: [vorgang()], korrekturen: [], unklar: null });
    expect(r.fehler).toEqual([]);
    expect(r.erfunden).toEqual([]);
    expect(r.richtig).toBe(r.pruefpunkte);
  });

  it("erkennt erfundene Pause, Menge, Material und Baustelle", () => {
    const v = vorgang({ baustelle_kandidaten: ["e-erfunden"] });
    v.stunden[0].pause_minuten_genannt = 30;
    v.material[1].menge = 8;
    v.material.push({ bezeichnung: "Wago-Klemmen", menge: 10, einheit: "Stück", zitat: "", unsicher: false });
    const r = bewerten(fall, { absicht: "bericht", vorgaenge: [v], korrekturen: [], unklar: null });
    expect(r.erfunden).toEqual(
      expect.arrayContaining(["Baustelle mit unbekannter ID: e-erfunden", "Pause: 30", "Menge LS-Schalter B16: 8", "Material: Wago-Klemmen", "Menge Wago-Klemmen: 10"]),
    );
  });

  it("lässt ausgeschriebene Zahlen und Werte aus dem Entwurf gelten", () => {
    const e14 = TESTSATZ.find((f) => f.id === "E14")!;
    const r = bewerten(e14, {
      absicht: "korrektur",
      vorgaenge: [],
      korrekturen: [{ feld: "stunden", bezeichnung: null, neue_menge: null, neue_einheit: null, neuer_text: null, neu_von: "08:00", neu_bis: "16:00", neu_dauer_stunden: null, entfernen: false, zitat: "bis 16 Uhr" }],
      unklar: null,
    });
    expect(r.erfunden).toEqual([]);
    expect(r.fehler).toEqual([]);
  });
});
