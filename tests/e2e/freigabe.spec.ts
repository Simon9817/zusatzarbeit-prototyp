import { expect, test, type Browser, type Page } from "@playwright/test";
import { anmelden, demoZuruecksetzen, schreibe } from "./hilfen";

test.beforeEach(() => demoZuruecksetzen());

/** Öffnet den neuesten Kundenlink aus dem Chat in einem Handy-Fenster (ohne Anmeldung). */
async function kundenseite(page: Page, browser: Browser) {
  const href = await page.getByLabel("Chatverlauf").locator('a[href*="/k/"]').first().getAttribute("href");
  expect(href).toMatch(/\/k\/[A-Za-z0-9_-]{43}$/);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const kunde = await ctx.newPage();
  await kunde.goto(href!);
  return { kunde, href: href!, ctx };
}

async function unterschreiben(kunde: Page, name: string) {
  await kunde.getByLabel("Ihr Name").fill(name);
  const feld = kunde.getByTestId("unterschriftenfeld");
  await feld.scrollIntoViewIfNeeded();
  const b = (await feld.boundingBox())!;
  await kunde.mouse.move(b.x + 20, b.y + b.height / 2);
  await kunde.mouse.down();
  for (let i = 1; i <= 15; i++) await kunde.mouse.move(b.x + 20 + i * 18, b.y + b.height / 2 + (i % 2 ? 25 : -25));
  await kunde.mouse.up();
  await kunde.getByRole("checkbox").check();
  await kunde.getByRole("button", { name: "Unterschreiben" }).click();
  await expect(kunde.getByText("Vielen Dank für Ihre Unterschrift")).toBeVisible();
}

test("Kernablauf Elektro: Freigabe vor Beginn → Regiebericht → Unterschrift → Korrektur braucht neue Unterschrift", async ({ page, browser }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");

  await schreibe(
    page,
    "Bei Berger muss die alte Unterverteilung im Keller erneuert werden. Grund: kein FI-Schutzschalter. Dauert ca. 4 Stunden.",
    /Antworte mit „ja“, dann bekommst du den Freigabe-Link/,
  );
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("Alte Unterverteilung im Keller erneuern");
  await schreibe(page, "ja", /Freigabe-Link für Familie Berger/);

  // Büro: fehlende Freigabe steht oben
  const buero = await page.context().newPage();
  await buero.goto("/heute");
  await expect(buero.getByRole("region", { name: /Fehlende Freigabe/ })).toContainText("Familie Berger");

  // Kunde gibt auf dem Handy frei
  const { kunde, ctx } = await kundenseite(page, browser);
  await expect(kunde.getByRole("heading", { name: "Bitte um Ihre Freigabe" })).toBeVisible();
  await expect(kunde.getByText("68,00 € pro Stunde")).toBeVisible();
  await kunde.getByLabel("Ihr Name").fill("Petra Berger");
  await kunde.getByRole("button", { name: "Freigeben" }).click();
  await expect(kunde.getByText("Vielen Dank, die Arbeit ist freigegeben")).toBeVisible();
  const bestaetigung = await kunde.request.get(`${(await kunde.getByRole("link", { name: "Bestätigung als PDF herunterladen" }).getAttribute("href"))!}`);
  expect((await bestaetigung.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Monteur sofort informiert
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("Freigabe da: Petra Berger", { timeout: 15_000 });

  await schreibe(page, "Bei Berger Unterverteilung im Keller erneuert, 8 bis 12 Uhr, 1 FI-Schutzschalter 40A und 6 LS-Schalter B16.", /vor Beginn freigegeben/);
  await schreibe(page, "ja", /Link zur Unterschrift/);

  const u = await kundenseite(page, browser);
  await expect(u.kunde.getByText("Von Ihnen vor Beginn freigegeben")).toBeVisible();
  await unterschreiben(u.kunde, "Petra Berger");
  const pdf = await u.kunde.request.get(`${u.href}/pdf`);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("hat den Regiebericht", { timeout: 15_000 });

  // Korrektur nach Unterschrift → Version 2, alter Link ungültig
  await schreibe(page, "es waren 7 Stück, nicht 6", /neue Unterschrift/);
  await u.kunde.reload();
  await expect(u.kunde.getByText("Dieser Link gilt nicht mehr")).toBeVisible();

  await buero.goto("/heute");
  const fehlend = buero.getByRole("region", { name: /Fehlende Unterschrift/ });
  await expect(fehlend).toContainText("Familie Berger");
  await fehlend.getByRole("link").first().click();
  await expect(buero.getByText("Version 2 ist noch nicht unterschrieben")).toBeVisible();
  await expect(buero.getByText("Material LS-Schalter B16: 6 Stück → 7 Stück")).toBeVisible();
  await expect(buero.getByText("unterschrieben", { exact: true }).first()).toBeVisible();
  await ctx.close();
  await u.ctx.close();
});

test("Ablehnung: Monteur erfährt es, Büro sieht die Begründung", async ({ page, browser }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");
  await schreibe(page, "Bei Bergmann im Treppenhaus muss die Beleuchtung erneuert werden, weil die Leuchten flackern. Ca. 3 Stunden.", /Freigabe-Link/);
  await schreibe(page, "ja", /Freigabe-Link für Bergmann Immobilien/);
  const { kunde, ctx } = await kundenseite(page, browser);
  await kunde.getByRole("button", { name: "Ablehnen" }).click();
  await kunde.getByLabel("Ihr Name").fill("Herr Bergmann");
  await kunde.getByLabel(/Begründung/).fill("Erst nächstes Jahr");
  await kunde.getByRole("button", { name: "Ablehnen bestätigen" }).click();
  await expect(kunde.getByText("Sie haben die Arbeit abgelehnt")).toBeVisible();
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("Bitte nicht ausführen", { timeout: 15_000 });

  await page.goto("/zusatzarbeiten?status=abgelehnt");
  await page.getByRole("link", { name: /Beleuchtung erneuern/ }).click();
  await expect(page.getByText("„Erst nächstes Jahr“", { exact: false })).toBeVisible();
  await ctx.close();
});

test("Arbeit ohne Freigabe wird markiert; Kunde antwortet nicht", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");
  await schreibe(page, "Bei Yilmaz muss im Empfang eine zusätzliche Steckdose gesetzt werden. Ca. 1 Stunde.", /Freigabe-Link/);
  await schreibe(page, "ja", /Freigabe-Link für Praxis Dr. Yilmaz/);

  // Büro: Kunde reagiert nicht
  await page.goto("/heute");
  await page.getByRole("region", { name: /Fehlende Freigabe/ }).getByRole("link").first().click();
  await page.getByRole("button", { name: "Kunde antwortet nicht" }).click();
  await expect(page.getByText("Keine Antwort").first()).toBeVisible();

  // Monteur macht es trotzdem → dauerhaft markiert
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");
  await schreibe(page, "Bei Yilmaz Steckdose im Empfang gesetzt, 1 Stunde, 1 Steckdose.", /noch nicht freigegeben/);
  await schreibe(page, "ja", /Gespeichert/);
  await page.goto("/heute");
  const ohne = page.getByRole("region", { name: /Ohne vorherige Freigabe/ });
  await expect(ohne).toContainText("Praxis Dr. Yilmaz");
});

test("Foto: Standortdaten entfernt, Foto im Bericht", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Foto (Demo)", exact: true }).click();
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("Foto gespeichert", { timeout: 15_000 });
  await schreibe(page, "Bei Berger in der Küche Zuleitung neu gezogen, 1 Stunde, kein Material", /Stimmt alles/);
  await schreibe(page, "ja", /Gespeichert/);
  await page.goto("/heute");
  await page.getByRole("region", { name: /Fehlende Unterschrift/ }).getByRole("link").first().click();
  await expect(page.getByText(/Fotos \(1\) · Standortdaten entfernt/)).toBeVisible();
});
