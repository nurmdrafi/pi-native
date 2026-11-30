// CDP endpoint for the kept scripts: BROWSER_CDP_ENDPOINT, else the port Chrome
// writes to DevToolsActivePort once remote debugging is enabled at
// chrome://inspect/#remote-debugging, else the fresh-profile fallback on :9222.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function activePortFile() {
	if (process.env.CHROME_USER_DATA_DIR) return join(process.env.CHROME_USER_DATA_DIR, "DevToolsActivePort");
	if (process.platform === "darwin") return join(homedir(), "Library/Application Support/Google/Chrome/DevToolsActivePort");
	if (process.platform === "win32") return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData/Local"), "Google/Chrome/User Data/DevToolsActivePort");
	return join(homedir(), ".config/google-chrome/DevToolsActivePort");
}

export function cdpEndpoint() {
	if (process.env.BROWSER_CDP_ENDPOINT) return process.env.BROWSER_CDP_ENDPOINT;
	try {
		const port = readFileSync(activePortFile(), "utf8").split("\n")[0].trim();
		if (/^\d+$/.test(port)) return `http://localhost:${port}`;
	} catch {}
	return "http://localhost:9222";
}
