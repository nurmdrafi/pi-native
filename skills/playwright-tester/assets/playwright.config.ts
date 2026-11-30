import { defineConfig } from "@playwright/test"

// Isolated by default: the installed Chrome binary, fresh profile, auth via a
// recorded storageState. Attach mode (opt-in) goes through e2e/fixtures/cdp.ts
// against the developer's already-running Chrome; the dev server must already
// be running there — tests fail fast if not.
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
    channel: "chrome", // installed Chrome binary for isolated launches
  },
})
