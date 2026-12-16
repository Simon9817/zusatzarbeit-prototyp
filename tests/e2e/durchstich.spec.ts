import { expect, test } from "@playwright/test";
import { anmelden, demoZuruecksetzen, schreibe } from "./hilfen";

test.beforeEach(() => demoZuruecksetzen());

test("Elektro: Nachricht → Regiebericht → Büro → PDF", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");

  await schreibe(
    page,
    "Bei Berger in der Küche die Zuleitung für die Arbeitsplatte neu gezogen. Von 7 bis halb 11. 18 Meter NYM 3x1,5 und zwei Abzweigdosen.",
    /Stimmt alles\?/,
  );
  await expect(page.getByLabel("Chatverlauf")).toContainText("07:00–10:30 = 3 Std. 30 Min.");
  await expect(page.getByLabel("Chatverlauf")).toContainText("KI-Assistent");

  // Korrektur ersetzt den Wert, keine Dublette
  await schreibe(page, "es waren 20 Meter, nicht 18", /20 m NYM 3x1,5/);
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).not.toContainText("18 m");

  await schreibe(page, "ja passt", /Gespeichert/);

  // Regiebericht ohne Unterschrift: Büro sieht ihn unter "Fehlende Unterschrift"
  await page.goto("/heute");
  const zuPruefen = page.getByRole("region", { name: /Fehlende Unterschrift/ });
  await expect(zuPruefen).toContainText("Familie Berger");
  await zuPruefen.getByRole("link").first().click();

  await expect(page.getByRole("heading", { name: "Familie Berger" })).toBeVisible();
  await expect(page.getByText("3,50").first()).toBeVisible();
  await expect(page.getByRole("cell", { name: /20\s+m/ })).toBeVisible();
  await expect(page.getByText("Vom Monteur bestätigt").first()).toBeVisible();

  // Jede Angabe führt zur Originalstelle
  const quellen = page.getByRole("link", { name: "Quelle" });
  const anzahl = await quellen.count();
  expect(anzahl).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < anzahl; i++) {
    const ziel = (await quellen.nth(i).getAttribute("href"))!;
    await expect(page.locator(ziel)).toHaveCount(1);
  }

  // PDF
  const id = page.url().split("/").pop()!;
  const pdf = await page.request.get(`/api/berichte/${id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Büro gibt zur Abrechnung frei
  await page.getByRole("button", { name: "Ohne Unterschrift prüfen" }).click();
  await expect(page.getByText("Geprüft, abrechnungsbereit").first()).toBeVisible();
});

test("Mehrdeutige Baustelle: Bot bietet Auswahl an", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await page.getByRole("link", { name: "Tobias Wenzel" }).click();
  await expect(page.getByRole("link", { name: "Tobias Wenzel" })).toHaveAttribute("aria-current", "true");
  await schreibe(page, "Gartenstraße Klingeltrafo getauscht, 1 Stunde, kein Material", /Antworte mit der Nummer/);
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("1. Bergmann Immobilien");
  await schreibe(page, "2", /Stimmt alles\?/);
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText("Wohnung 2. OG");
});

test("Nachricht ohne Bezug wird freundlich zurückverwiesen", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  await schreibe(page, "Weißt du wie Bayern gespielt hat?", /nur Infos zur Arbeit/);
});

test("Doppelte Zustellung wird nur einmal verarbeitet", async ({ page }) => {
  await anmelden(page);
  await page.goto("/simulator");
  const maId = new URL(page.url()).searchParams.get("ma") ?? (await page.getByRole("link", { name: "Kevin Brandt" }).getAttribute("href"))!.split("=")[1];
  const senden = () =>
    page.evaluate(async (ma) => {
      const f = new FormData();
      f.set("mitarbeiterId", ma);
      f.set("typ", "text");
      f.set("text", "Bei Berger Steckdose getauscht");
      f.set("anbieterId", "doppelt-1");
      return (await fetch("/api/simulator", { method: "POST", body: f })).json();
    }, maId);
  expect(await senden()).toEqual({ status: "angenommen" });
  expect(await senden()).toEqual({ status: "doppelt" });
});
