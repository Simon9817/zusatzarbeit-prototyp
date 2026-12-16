import { expect, test, type Page } from "@playwright/test";
import { anmelden, demoZuruecksetzen } from "./hilfen";

test.use({ actionTimeout: 20_000 });
test.beforeEach(() => demoZuruecksetzen());

const schritt = (page: Page, nr: number) => page.getByRole("region", { name: "Monteur" }).locator("ol > li").nth(nr - 1);
const chat = (page: Page) => page.getByLabel("Chatverlauf").locator("li").first();

async function senden(page: Page, nr: number, antwort: RegExp) {
  await schritt(page, nr).getByRole("button", { name: /Senden/ }).click();
  await expect(chat(page)).toContainText(antwort, { timeout: 15_000 });
}

test("Vorführung Elektro: Freigabe und Unterschrift im geteilten Bildschirm", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ablauf einmal am großen Bildschirm");
  test.setTimeout(180_000);
  await anmelden(page);
  await page.goto("/demo");
  const rechts = page.frameLocator('iframe[name="rechts"]');
  await expect(rechts.getByRole("heading", { name: "Heute" })).toBeVisible({ timeout: 20_000 });
  // Im Rahmen kein doppelter Kopf
  await expect(rechts.getByRole("navigation", { name: "Hauptnavigation" })).toHaveCount(0);

  await senden(page, 1, /Foto/);
  await senden(page, 2, /Antworte mit „ja“/);
  await senden(page, 3, /Freigabe-Link für Familie Berger/);
  await expect(rechts.getByRole("region", { name: /Fehlende Freigabe/ })).toContainText("Familie Berger", { timeout: 15_000 });

  // Link im Chat öffnet rechts die Kundenseite
  await page.getByLabel("Chatverlauf").locator('a[href*="/k/"]').first().click();
  await expect(rechts.getByRole("heading", { name: "Bitte um Ihre Freigabe" })).toBeVisible();
  await rechts.getByLabel("Ihr Name").fill("Petra Berger");
  await rechts.getByRole("button", { name: "Freigeben" }).click();
  await expect(rechts.getByText("Vielen Dank, die Arbeit ist freigegeben")).toBeVisible();
  await expect(chat(page)).toContainText("Freigabe da: Petra Berger", { timeout: 15_000 });

  await senden(page, 6, /vor Beginn freigegeben/);
  await senden(page, 7, /Link zur Unterschrift/);
  await page.getByLabel("Chatverlauf").locator('a[href*="/k/"]').first().click();
  await rechts.getByLabel("Ihr Name").fill("Petra Berger");
  const feld = rechts.getByTestId("unterschriftenfeld");
  await feld.scrollIntoViewIfNeeded();
  const b = (await feld.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(b.x + 20 + i * 18, b.y + b.height / 2 + (i % 2 ? 25 : -25));
  await page.mouse.up();
  await rechts.getByRole("checkbox").check();
  await rechts.getByRole("button", { name: "Unterschreiben" }).click();
  await expect(rechts.getByText("Vielen Dank für Ihre Unterschrift")).toBeVisible();
  await expect(chat(page)).toContainText("hat den Regiebericht", { timeout: 15_000 });

  // Hinweis-Schritt zeigt rechts die Übersicht, Fortschritt bleibt nach Neuladen
  await schritt(page, 9).getByRole("link", { name: "Rechts zeigen" }).click();
  await expect(rechts.getByRole("heading", { name: "Heute" })).toBeVisible();
  await page.reload();
  await expect(schritt(page, 9)).toContainText("✓");

  // Zurücksetzen: Chat leer von heute, Fortschritt weg
  await page.getByRole("button", { name: "Demo zurücksetzen" }).click();
  await expect(page.getByText("Demo zurückgesetzt")).toBeVisible({ timeout: 30_000 });
  await expect(schritt(page, 9)).not.toContainText("✓");
  await expect(page.getByLabel("Chatverlauf")).not.toContainText("Petra Berger");
});

test("Vorführung SHK: Rohrschaden ohne Freigabe", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Ablauf einmal am großen Bildschirm");
  await anmelden(page, "shk");
  await page.goto("/demo");
  await expect(page.getByRole("link", { name: "Rohrschaden ohne Kunde vor Ort" })).toHaveAttribute("aria-current", "true");
  await senden(page, 1, /Foto/);
  await senden(page, 2, /ohne vorherige Freigabe|Notfall/i);
  await senden(page, 3, /Link zur Unterschrift|bestätigt/);
  const rechts = page.frameLocator('iframe[name="rechts"]');
  await expect(rechts.getByRole("region", { name: /Fehlende Unterschrift/ })).toContainText("Kessler", { timeout: 15_000 });
});

test("Vorführung passt ohne Querscrollen auf Handy und Desktop", async ({ page }, info) => {
  await anmelden(page);
  await page.goto("/demo?szenario=elektro-tagesbericht");
  await expect(page.getByRole("link", { name: "Tagesbericht mit Behinderung" })).toHaveAttribute("aria-current", "true");
  const breite = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(breite).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-demo.png`, fullPage: true });
});
