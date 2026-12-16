import { expect, test } from "@playwright/test";
import { anmelden, demoZuruecksetzen, schreibe } from "./hilfen";

test.beforeEach(() => demoZuruecksetzen());

const SEITEN = [
  { pfad: "/baustellen", titel: "Baustellen" },
  { pfad: "/berichte", titel: "Berichte" },
  { pfad: "/stunden", titel: "Stunden" },
  { pfad: "/uebergabe", titel: "Übergabe an die Abrechnung" },
  { pfad: "/eingang", titel: "Eingang" },
  { pfad: "/einstellungen", titel: "Einstellungen" },
];

test("Alle Büro-Seiten laden ohne Fehler und ohne seitliches Scrollen", async ({ page }, info) => {
  await anmelden(page);
  for (const s of SEITEN) {
    await page.goto(s.pfad);
    await expect(page.getByRole("heading", { level: 1, name: s.titel })).toBeVisible();
    const breit = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(breit, `${s.pfad} scrollt seitlich`).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/screens/${info.project.name}${s.pfad.replace(/\//g, "_")}.png`, fullPage: true });
  }
});

test("Baustelle: Verlauf, Suche und Stunden", async ({ page }, info) => {
  await anmelden(page);
  await page.goto("/baustellen");
  await page.getByRole("link", { name: /Treppenhaus Gartenstraße 3/ }).click();
  await expect(page.getByRole("heading", { name: "Verlauf" })).toBeVisible();
  await expect(page.getByText("Behinderung: Maler im 2. OG")).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}_baustelle.png`, fullPage: true });

  await page.goto("/berichte?q=steckdose");
  await expect(page.getByText(/Zusätzliche Steckdose im Bad/)).toBeVisible();
  await expect(page.getByText(/Leitungen für die neue Treppenhausbeleuchtung/)).toHaveCount(0);
});

test("Übergabe: CSV und Rechnungsentwurf herunterladen, dann übergeben", async ({ page }) => {
  await anmelden(page);
  await page.goto("/uebergabe");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV herunterladen" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/^Abrechnung_.*\.csv$/);
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Rechnungsentwurf (PDF)" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/^Rechnungsentwurf_.*\.pdf$/);
  await page.getByRole("button", { name: "Auswahl als übergeben markieren" }).click();
  await expect(page.getByText("Bitte zuerst bestätigen")).toBeVisible();
  await page.getByLabel(/sind in die Abrechnung übertragen/).check();
  await page.getByRole("button", { name: "Auswahl als übergeben markieren" }).click();
  await expect(page.getByText("2 Berichte als übergeben markiert")).toBeVisible();
  await expect(page.getByText("Nichts abrechnungsbereit")).toBeVisible();
});

test("Einstellungen: Mitarbeiter anlegen", async ({ page }) => {
  await anmelden(page);
  await page.goto("/einstellungen");
  await page.getByText("+ Mitarbeiter hinzufügen").click();
  const neu = page.locator("details", { hasText: "+ Mitarbeiter hinzufügen" });
  await neu.getByLabel("Name").fill("Mia Test");
  await neu.getByLabel("Handynummer").fill("0151 99999999");
  await neu.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByText("+4915199999999")).toBeVisible();
});

test("Chat: Tagesbericht mit Behinderung und letzten Eintrag ändern", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await schreibe(
    page,
    "Tagesbericht Treppenhaus Bergmann: Leuchten im EG und 1. OG montiert laut Auftrag, 7 bis 15:30, 30 Min Pause, kein Material. Behinderung: Gerüst im 2. OG war noch nicht abgebaut.",
    /Behinderung: Gerüst/,
  );
  await schreibe(page, "ja", /Gespeichert/);
  await schreibe(page, "letzten Eintrag ändern", /Was soll ich ändern/);
  await schreibe(page, "es war bis 16 Uhr", /Version 2/);
});
