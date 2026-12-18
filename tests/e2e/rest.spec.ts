import { expect, test } from "@playwright/test";
import { anmelden, demoZuruecksetzen } from "./hilfen";

test.beforeEach(() => demoZuruecksetzen());

test("Einstellungen: Frist für Freigaben speichern", async ({ page }) => {
  await anmelden(page);
  await page.goto("/einstellungen#frist");
  const bereich = page.getByRole("region", { name: "Frist für Freigaben" });
  await bereich.getByLabel("Frist (Stunden)").fill("2");
  await bereich.getByRole("button", { name: "Speichern" }).click();
  await expect(bereich.getByText("Nach 2 Stunden ohne Entscheidung")).toBeVisible();
});

test("Büro: Freigabe einer Zusatzarbeit als PDF", async ({ page }) => {
  await anmelden(page);
  // Im Demo-Verlauf ist diese Zusatzarbeit abrechnungsbereit.
  await page.goto("/zusatzarbeiten?status=abrechnungsbereit");
  await page.getByRole("link", { name: /Zusätzliche Steckdose im Bad/ }).first().click();
  const href = await page.getByRole("link", { name: "Freigabe als PDF" }).getAttribute("href");
  const pdf = await page.request.get(href!);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
});

test("Sprachtest ohne Schlüssel erklärt, was fehlt, und passt auf jeden Bildschirm", async ({ page }, info) => {
  await anmelden(page);
  await page.goto("/sprachtest");
  await expect(page.getByText("Noch kein Sprachdienst angeschlossen.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-sprachtest.png`, fullPage: true });
  await page.goto("/einstellungen");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-einstellungen.png`, fullPage: true });
});
