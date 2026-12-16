import { describe, expect, it } from "vitest";
import { versionsUnterschiede } from "@/lib/domain/vergleich";
import { neuerToken, tokenFormatGueltig, tokenHash } from "@/lib/domain/token";
import { werteAus, zusatzTitel } from "@/lib/providers/ai/beispiel";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";

const basis: BerichtInhalt = {
  bericht_id: "x", art: "regie", datum: "2026-12-16", betrieb: "B", kunde: "K", baustelle: "S", adresse: null, monteur: "T",
  taetigkeit: "Kabel gezogen", behinderung: null,
  stunden: [{ name: "Tobias", von: "07:00", bis: "10:30", pause_minuten: null, dauer_minuten: 210 }],
  summe_minuten: 210,
  material: [{ bezeichnung: "NYM 3x1,5", menge: 18, einheit: "m" }],
  material_keins: false,
};

describe("Versionsvergleich", () => {
  it("nennt geänderte, neue und gestrichene Werte", () => {
    const neu: BerichtInhalt = {
      ...basis,
      material: [{ bezeichnung: "NYM 3x1,5", menge: 20, einheit: "m" }, { bezeichnung: "Abzweigdose", menge: 2, einheit: "Stück" }],
      stunden: [],
    };
    expect(versionsUnterschiede(basis, neu)).toEqual([
      "Zeit gestrichen: Tobias 07:00–10:30, 3 Std. 30 Min.",
      "Material NYM 3x1,5: 18 m → 20 m",
      "Material neu: 2 Stück Abzweigdose",
    ]);
    expect(versionsUnterschiede(basis, basis)).toEqual([]);
  });
});

describe("Kundenlink-Token", () => {
  it("ist lang, zufällig und wird nur als Hash gespeichert", () => {
    const a = neuerToken();
    expect(tokenFormatGueltig(a)).toBe(true);
    expect(a).not.toBe(neuerToken());
    expect(tokenHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash(a)).not.toContain(a);
    expect(tokenFormatGueltig("../../etc")).toBe(false);
  });
});

describe("Beispielmodus: Zusatzarbeit und mehrere Baustellen", () => {
  const baustellen = [
    { id: "a", bezeichnung: "Küche", kunde: "Familie Berger", adresse: null, suchbegriffe: ["Berger"] },
    { id: "y", bezeichnung: "Praxisumbau Empfang", kunde: "Praxis Dr. Yilmaz", adresse: null, suchbegriffe: ["Praxis", "Yilmaz"] },
  ];
  const e = (nachricht: string) => ({ nachricht, heute: "2026-12-16", absenderName: "T", baustellen, offenerEntwurf: null, erwartet: null });

  it("macht aus 'muss … werden' einen Titel und erkennt: noch nicht erledigt", () => {
    expect(zusatzTitel("Bei Berger muss die alte Unterverteilung im Keller erneuert werden")).toBe("Alte Unterverteilung im Keller erneuern");
    const r = werteAus(e("Bei Berger muss die alte Unterverteilung erneuert werden. Grund: kein FI-Schutzschalter. Dauert ca. 4 Stunden."));
    expect(r.absicht).toBe("zusatzarbeit_vorher");
    expect(r.vorgaenge[0].zusatzarbeit).toMatchObject({ schon_erledigt: false, grund: "Kein FI-Schutzschalter", geschaetzte_stunden_genannt: 4 });
  });

  it("teilt eine Nachricht mit zwei Baustellen auf", () => {
    const r = werteAus(e("Bei Berger Steckdose getauscht, 1 Stunde, 1 Steckdose. Danach bei Yilmaz Kabel gezogen, 13 bis 15 Uhr, 12 m NYM-J 3x1,5."));
    expect(r.vorgaenge.map((v) => v.baustelle_kandidaten)).toEqual([["a"], ["y"]]);
    expect(r.vorgaenge[1].stunden[0]).toMatchObject({ von: "13:00", bis: "15:00" });
  });
});
