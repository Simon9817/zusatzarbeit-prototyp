import { describe, expect, it } from "vitest";
import { telefonNormalisieren } from "@/lib/domain/telefon";
import { euroZuCent, centZuEingabe } from "@/lib/domain/geld-eingabe";
import { kalenderwoche, wochenbeginn, tageAddieren } from "@/lib/domain/woche";
import { csv, zelle } from "@/lib/export/csv";

describe("Telefon", () => {
  it("normalisiert deutsche Handynummern", () => {
    expect(telefonNormalisieren("0151 234 567 89")).toBe("+4915123456789");
    expect(telefonNormalisieren("+49 (151) 23456789")).toBe("+4915123456789");
    expect(telefonNormalisieren("0049151-23456789")).toBe("+4915123456789");
    expect(telefonNormalisieren("abc")).toBeNull();
    expect(telefonNormalisieren("0151")).toBeNull();
  });
});

describe("Geld-Eingabe", () => {
  it("versteht deutsche Schreibweisen", () => {
    expect(euroZuCent("68")).toBe(6800);
    expect(euroZuCent("68,50 €")).toBe(6850);
    expect(euroZuCent("0,95")).toBe(95);
    expect(euroZuCent("1.234,50")).toBe(123450);
    expect(euroZuCent("")).toBeNull();
    expect(euroZuCent("-3")).toBeNaN();
    expect(centZuEingabe(6850)).toBe("68,50");
  });
});

describe("Woche", () => {
  it("findet Montag und Kalenderwoche", () => {
    expect(wochenbeginn("2026-12-16")).toBe("2026-12-14");
    expect(wochenbeginn("2026-12-20")).toBe("2026-12-14");
    expect(wochenbeginn("2026-12-14")).toBe("2026-12-14");
    expect(kalenderwoche("2026-12-16")).toBe(51);
    expect(kalenderwoche("2027-01-01")).toBe(53);
    expect(tageAddieren("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("CSV", () => {
  it("Semikolon, Dezimalkomma, Anführungszeichen, Formelschutz", () => {
    expect(zelle(1.5)).toBe("1,5");
    expect(zelle('Rohr "15"; neu')).toBe('"Rohr ""15""; neu"');
    expect(zelle("=SUMME(A1)")).toBe("'=SUMME(A1)");
    expect(zelle(null)).toBe("");
    expect(csv(["A", "B"], [[1, "x"]])).toBe("﻿A;B\r\n1;x\r\n");
  });
});
