import { chromium, type Page } from "@playwright/test"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

// Attach mode: the developer's running Chrome. The existing localStorage
// token is the auth for both UI and API calls — never automate login when
// a real session already exists.
// Endpoint: E2E_CDP_ENDPOINT, else the WebSocket path Chrome writes to
// DevToolsActivePort once remote debugging is enabled at chrome://inspect
// (that route serves no /json/version), else a Chrome started with
// --remote-debugging-port=9222.
function activePortEndpoint(): string | undefined {
  const dir =
    process.env.CHROME_USER_DATA_DIR ??
    (process.platform === "darwin"
      ? join(homedir(), "Library/Application Support/Google/Chrome")
      : process.platform === "win32"
        ? join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData/Local"), "Google/Chrome/User Data")
        : join(homedir(), ".config/google-chrome"))
  const file = join(dir, "DevToolsActivePort")
  if (!existsSync(file)) return undefined
  const [port, path] = readFileSync(file, "utf8").split("\n").map((s) => s.trim())
  return /^\d+$/.test(port) && path ? `ws://localhost:${port}${path}` : undefined
}

export const CDP_ENDPOINT = process.env.E2E_CDP_ENDPOINT || activePortEndpoint() || "http://localhost:9222"
export const APP_URL = process.env.E2E_APP_URL || "http://localhost:3000"

export async function getAppPage(): Promise<Page> {
  let browser
  try {
    // noDefaults: Chrome 155+ rejects browser-level Browser.setDownloadBehavior
    browser = await chromium.connectOverCDP(CDP_ENDPOINT, { noDefaults: true })
  } catch {
    throw new Error(
      `Cannot connect to Chrome at ${CDP_ENDPOINT}.\n` +
        "Attach mode needs one of:\n" +
        "  - E2E_CDP_ENDPOINT=<ws:// or http:// endpoint>\n" +
        "  - Chrome with remote debugging enabled at chrome://inspect/#remote-debugging (no debug flags)\n" +
        "  - Chrome started with --remote-debugging-port=9222\n" +
        "Run /browser stop first if the browser tool is connected."
    )
  }
  const context = browser.contexts()[0]
  if (!context) throw new Error("No browser context on CDP connection.")
  // A tab of our own: the user's open tabs are never navigated.
  const page = await context.newPage()
  await page.goto(APP_URL)
  return page
}
