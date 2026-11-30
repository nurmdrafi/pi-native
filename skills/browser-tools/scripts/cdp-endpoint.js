// CDP connection options for the kept scripts: BROWSER_CDP_ENDPOINT, else the
// WebSocket path Chrome writes to DevToolsActivePort once remote debugging is
// enabled at chrome://inspect/#remote-debugging (that route serves no
// /json/version, so only a ws endpoint works), else the fresh-profile fallback.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function activePortFile() {
	if (process.env.CHROME_USER_DATA_DIR) return join(process.env.CHROME_USER_DATA_DIR, "DevToolsActivePort");
	if (process.platform === "darwin") return join(homedir(), "Library/Application Support/Google/Chrome/DevToolsActivePort");
	if (process.platform === "win32") return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData/Local"), "Google/Chrome/User Data/DevToolsActivePort");
	return join(homedir(), ".config/google-chrome/DevToolsActivePort");
}

/** Spread into puppeteer.connect(). */
export function cdpConnect() {
	const env = process.env.BROWSER_CDP_ENDPOINT;
	if (env) return env.startsWith("ws") ? { browserWSEndpoint: env } : { browserURL: env };
	try {
		const [port, path] = readFileSync(activePortFile(), "utf8").split("\n").map((s) => s.trim());
		if (/^\d+$/.test(port) && path) return { browserWSEndpoint: `ws://localhost:${port}${path}` };
	} catch {}
	return { browserURL: "http://localhost:9222" };
}
