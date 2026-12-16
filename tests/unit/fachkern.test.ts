import { describe, expect, it } from "vitest";
import { berechneDauer, summeMinuten } from "@/lib/domain/zeit";
import { zahlBelegt, zitatBelegt } from "@/lib/domain/zahlen";
import { pruefeBerichtUebergang, pruefeZusatzarbeitUebergang, UnerlaubterUebergang } from "@/lib/domain/zustaende";
import { inhaltsHash } from "@/lib/domain/hash";
import { istZustimmung } from "@/lib/verarbeitung/zustimmung";
import { uhrzeitBelegt } from "@/lib/verarbeitung/bericht";

describe("Zeitrechnung (macht der Code, nie die KI)", () => {
  it("rechnet von/bis mit Pause", () => {
    expect(berechneDauer({ von: "07:00", bis: "15:30", dauerStunden: null, pauseMinuten: 30 })).toMatchObject({ ok: true, dauerMinuten: 480 });
  });
  it("rechnet genannte Dauer", () => {
    expect(berechneDauer({ von: null, bis: null, dauerStunden: 2.5, pauseMinuten: null })).toMatchObject({ ok: true, dauerMinuten: 150 });
  });
  it("erkennt Widerspruch zwischen Uhrzeiten und Dauer", () => {
    expect(berechneDauer({ von: "07:00", bis: "10:00", dauerStunden: 5, pauseMinuten: null })).toEqual({ ok: false, grund: "widerspruch" });
  });
  it("meldet fehlende Zeit statt zu raten", () => {
    expect(berechneDauer({ von: "07:00", bis: null, dauerStunden: null, pauseMinuten: null })).toEqual({ ok: false, grund: "fehlt" });
  });
  it("summiert", () => {
    expect(summeMinuten([{ dauer_minuten: 90 }, { dauer_minuten: 45 }])).toBe(135);
  });
});

describe("Schutz gegen erfundene Werte", () => {
  it("Zahl muss im Zitat stehen", () => {
    expect(zahlBelegt(18, "18 Meter NYM")).toBe(true);
    expect(zahlBelegt(2, "zwei Abzweigdosen")).toBe(true);
    expect(zahlBelegt(2.5, "zweieinhalb Stunden")).toBe(true);
    expect(zahlBelegt(20, "18 Meter NYM")).toBe(false);
  });
  it("Zitat muss in der Nachricht stehen", () => {
    expect(zitatBelegt("Von 7 bis halb 11", "Heute von 7 bis halb 11 bei Berger")).toBe(true);
    expect(zitatBelegt("von 8 bis 12", "Heute von 7 bis halb 11 bei Berger")).toBe(false);
  });
  it("Uhrzeiten gegen Zitat prüfen", () => {
    expect(uhrzeitBelegt("10:30", "halb 11")).toBe(true);
    expect(uhrzeitBelegt("07:00", "von 7 bis halb 11")).toBe(true);
    expect(uhrzeitBelegt("08:00", "von 7 bis halb 11")).toBe(false);
    expect(uhrzeitBelegt("07:45", "dreiviertel acht")).toBe(true);
  });
});

describe("Zustandsmaschinen", () => {
  it("erlaubt den normalen Weg", () => {
    expect(() => pruefeBerichtUebergang("entwurf", "bestaetigt")).not.toThrow();
    expect(() => pruefeBerichtUebergang("bestaetigt", "geprueft")).not.toThrow();
    expect(() => pruefeBerichtUebergang("unterschrieben", "bestaetigt")).not.toThrow();
  });
  it("verbietet Sprünge", () => {
    expect(() => pruefeBerichtUebergang("entwurf", "geprueft")).toThrow(UnerlaubterUebergang);
    expect(() => pruefeBerichtUebergang("uebergeben", "bestaetigt")).toThrow(UnerlaubterUebergang);
    expect(() => pruefeZusatzarbeitUebergang("abgelehnt", "freigegeben")).toThrow(UnerlaubterUebergang);
    expect(() => pruefeZusatzarbeitUebergang("entwurf", "freigegeben")).toThrow(UnerlaubterUebergang);
  });
});

describe("Prüfsumme", () => {
  it("ist unabhängig von der Reihenfolge der Schlüssel", () => {
    expect(inhaltsHash({ a: 1, b: [1, 2] })).toBe(inhaltsHash({ b: [1, 2], a: 1 }));
    expect(inhaltsHash({ a: 1 })).not.toBe(inhaltsHash({ a: 2 }));
  });
});

describe("Zustimmung", () => {
  it.each(["ja", "Ja passt", "passt so, danke", "ok", "👍"])("%s ist Zustimmung", (t) => expect(istZustimmung(t)).toBe(true));
  it.each(["ja aber 20 Meter", "nein", "danke", "es waren 20 Meter"])("%s ist keine", (t) => expect(istZustimmung(t)).toBe(false));
});
