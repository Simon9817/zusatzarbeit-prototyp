import { expect, type Page } from "@playwright/test";
import { execSync } from "node:child_process";

export async function anmelden(page: Page, gewerk: "elektro" | "shk" = "elektro") {
  const zugang =
    gewerk === "elektro"
      ? ["buero@elektro-kraemer.test", "Demo-Elektro-2026!"]
      : ["buero@sommer-haustechnik.test", "Demo-SHK-2026!"];
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(zugang[0]);
  await page.getByLabel("Passwort").fill(zugang[1]);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/heute/);
}

export function demoZuruecksetzen() {
  execSync("npx tsx --conditions=react-server scripts/seed.ts", { stdio: "ignore" });
}

/** Schickt eine Nachricht im Simulator und wartet auf die Antwort des Bots. */
export async function schreibe(page: Page, text: string, erwarteteAntwort: RegExp) {
  await page.getByRole("textbox", { name: "Nachricht" }).fill(text);
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByLabel("Chatverlauf").locator("li").first()).toContainText(erwarteteAntwort, { timeout: 15_000 });
}
