import { describe, expect, it } from "vitest";
import { werteAus } from "@/lib/providers/ai/beispiel";
import type { KiEingabe } from "@/lib/ki/schema";

const basis: Omit<KiEingabe, "nachricht"> = {
  heute: "2026-12-16",
  absenderName: "Tobias Wenzel",
  baustellen: [
    { id: "b1", bezeichnung: "Küche und Bad", kunde: "Familie Berger", adresse: "Lindenweg 12", suchbegriffe: ["Berger", "Lindenweg"] },
    { id: "b2", bezeichnung: "Treppenhaus", kunde: "Bergmann Immobilien", adresse: "Gartenstraße 3", suchbegriffe: ["Gartenstraße"] },
    { id: "b3", bezeichnung: "Wohnung 2. OG", kunde: "Bergmann Immobilien", adresse: "Gartenstraße 3", suchbegriffe: ["Gartenstraße"] },
  ],
  offenerEntwurf: null,
  erwartet: null,
};

describe("Beispielmodus (Mustererkennung ohne KI)", () => {
  it("liest den Elektro-Regiefall", () => {
    const a = werteAus({ ...basis, nachricht: "Bei Berger die Leitung neu gezogen. Von 7 bis halb 11. 18 Meter NYM 3x1,5 und zwei Abzweigdosen." });
    expect(a.absicht).toBe("bericht");
    const v = a.vorgaenge[0];
    expect(v.baustelle_kandidaten).toEqual(["b1"]);
    expect(v.stunden[0]).toMatchObject({ von: "07:00", bis: "10:30" });
    expect(v.material.map((m) => [m.menge, m.einheit])).toEqual([[18, "m"], [2, "Stück"]]);
  });
  it("erkennt Zusatzarbeit vor Beginn", () => {
    const a = werteAus({ ...basis, nachricht: "Bei Berger hat die Küchenleitung keinen Schutzleiter, muss neu, ungefähr drei Stunden plus Material." });
    expect(a.absicht).toBe("zusatzarbeit_vorher");
    expect(a.vorgaenge[0].zusatzarbeit?.schon_erledigt).toBe(false);
  });
  it("liefert mehrere Kandidaten bei mehrdeutiger Baustelle", () => {
    const a = werteAus({ ...basis, nachricht: "Gartenstraße Klingeltrafo getauscht, 1 Stunde" });
    expect(a.vorgaenge[0].baustelle_kandidaten.sort()).toEqual(["b2", "b3"]);
  });
  it("erkennt Korrektur", () => {
    const a = werteAus({ ...basis, nachricht: "es waren 20 Meter, nicht 18" });
    expect(a.absicht).toBe("korrektur");
    expect(a.korrekturen[0]).toMatchObject({ feld: "material", neue_menge: 20 });
  });
  it("erfindet bei fehlender Zeit nichts", () => {
    const a = werteAus({ ...basis, nachricht: "Bei Berger Steckdose getauscht" });
    expect(a.vorgaenge[0].stunden).toEqual([]);
  });
  it("Nachricht ohne Bezug", () => {
    expect(werteAus({ ...basis, nachricht: "Weißt du wie Bayern gespielt hat?" }).absicht).toBe("kein_bezug");
  });
});
