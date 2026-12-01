import { defineConfig } from "@playwright/test"

// Isolated by default: use Playwright-managed Chromium with a fresh context
// and optional recorded storageState. This template also expects an app server
// to be running. Attach mode (opt-in) is separate: see e2e/fixtures/cdp.ts.
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1, // attach mode: one shared browser, one shared record; isolated runs may raise it
  reporter: [["list"], ["json", { outputFile: "e2e/reports/report.json" }]],
  use: {
    baseURL: process.env.E2E_APP_URL || "http://localhost:3000",
    storageState: process.env.E2E_STORAGE_STATE,
  },
})
