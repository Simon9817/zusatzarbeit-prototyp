import { defineConfig, devices } from "@playwright/test";

/**
 * Kernabläufe im Browser. Startet die App selbst, falls sie nicht läuft.
 * CHROME_PFAD erlaubt einen vorhandenen Chrome statt des Playwright-Downloads.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  globalSetup: "./tests/e2e/vorbereitung.ts",
  use: {
    baseURL: "http://localhost:3000",
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    launchOptions: process.env.CHROME_PFAD ? { executablePath: process.env.CHROME_PFAD } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "handy", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: { command: "npm run dev", url: "http://localhost:3000/anmelden", reuseExistingServer: true, timeout: 120_000 },
});
