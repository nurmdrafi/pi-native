#!/usr/bin/env node

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { prepareProfile, singletonFiles } from "./browser-profile.js";

const useProfile = process.argv[2] === "--profile";

if (process.argv[2] && process.argv[2] !== "--profile") {
	console.log("Usage: browser-start.js [--profile]");
	console.log("\nOptions:");
	console.log("  --profile  Copy your default Chrome profile (cookies, logins)");
	process.exit(1);
}

const IS_MAC = process.platform === "darwin";
const SCRAPING_DIR = join(homedir(), IS_MAC ? "Library/Caches" : ".cache", "browser-tools");

// --- Cross-platform Chrome discovery -------------------------------------
// Priority: CHROME_PATH env > platform candidates > PATH lookup.
function findChrome() {
	if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
	const candidates = IS_MAC
		? [
				"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
				"/Applications/Chromium.app/Contents/MacOS/Chromium",
			]
		: [
				"/usr/bin/google-chrome",
				"/usr/bin/google-chrome-stable",
				"/usr/bin/chromium-browser",
				"/usr/bin/chromium",
				"/snap/bin/chromium",
			];
	for (const c of candidates) {
		if (fs.existsSync(c)) return c;
	}
	// Bare-name PATH lookup (covers Nix, homebrew, local installs)
	for (const name of ["google-chrome", "google-chrome-stable", "chromium-browser", "chromium", "chrome"]) {
		const executable = commandPath(name);
		if (executable) return executable;
	}
	return null;
}

function defaultProfileDir() {
	return join(homedir(), IS_MAC ? "Library/Application Support/Google/Chrome" : ".config/google-chrome");
}

function commandPath(name) {
	try {
		return execFileSync("sh", ["-c", 'command -v "$1"', "sh", name], {
			stdio: ["ignore", "pipe", "ignore"], encoding: "utf8",
		}).trim();
	} catch {
		return null;
	}
}

// Check if already running on :9222
try {
	const browser = await puppeteer.connect({
		browserURL: "http://localhost:9222",
		defaultViewport: null,
	});
	await browser.disconnect();
	console.log("✓ Chrome already running on :9222");
	process.exit(0);
} catch {}

prepareProfile(SCRAPING_DIR);

if (useProfile) {
	const src = defaultProfileDir();
	if (!fs.existsSync(src)) {
		console.log("WARNING: No Chrome profile found at " + src + " — starting fresh");
	} else {
		console.log("Syncing profile...");
		const rsync = commandPath("rsync");
		if (rsync) {
			const exclude = [...singletonFiles, "*/Sessions/*", "*/Current Session", "*/Current Tabs", "*/Last Session", "*/Last Tabs"];
			execFileSync(rsync, ["-a", "--delete", ...exclude.map((name) => "--exclude=" + name), "--", src + "/", SCRAPING_DIR + "/"], { stdio: "pipe" });
		} else {
			// Plain copy has no --delete semantics. Drop any copied lock entries.
			execFileSync("cp", ["-a", "--", src + "/.", SCRAPING_DIR + "/"], { stdio: "pipe" });
			prepareProfile(SCRAPING_DIR);
		}
	}
}

const chromePath = findChrome();
if (!chromePath) {
	console.error("✗ No Chrome/Chromium executable found.");
	console.error("  Set CHROME_PATH=/path/to/chrome and retry.");
	process.exit(1);
}

// Start Chrome with flags to force new instance
spawn(
	chromePath,
	[
		"--remote-debugging-port=9222",
		"--user-data-dir=" + SCRAPING_DIR,
		"--no-first-run",
		"--no-default-browser-check",
	],
	{ detached: true, stdio: "ignore" },
).unref();

// Wait for Chrome to be ready
let connected = false;
for (let i = 0; i < 30; i++) {
	try {
		const browser = await puppeteer.connect({
			browserURL: "http://localhost:9222",
			defaultViewport: null,
		});
		await browser.disconnect();
		connected = true;
		break;
	} catch {
		await new Promise((r) => setTimeout(r, 500));
	}
}

if (!connected) {
	console.error("✗ Failed to connect to Chrome (tried: " + chromePath + ")");
	process.exit(1);
}

console.log("✓ Chrome started on :9222" + (useProfile ? " with your profile" : "") + " (" + chromePath + ")");
