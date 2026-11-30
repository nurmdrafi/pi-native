#!/usr/bin/env node

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

if (process.argv.length > 2) {
	console.log("Usage: browser-start.js");
	console.log("\nLaunches a fresh-profile Chrome on :9222 (no logins). For your own Chrome, enable");
	console.log("remote debugging at chrome://inspect/#remote-debugging and use the browser tool.");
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

// Fresh profile dir: create it and drop Chrome's stale lock files (a symlinked dir is refused).
const SINGLETON_FILES = ["SingletonLock", "SingletonSocket", "SingletonCookie"];
function prepareProfile(directory) {
	fs.mkdirSync(directory, { recursive: true });
	if (!fs.lstatSync(directory).isDirectory()) {
		throw new Error("Chrome profile directory must be a directory, not a symlink");
	}
	for (const name of SINGLETON_FILES) {
		try {
			fs.unlinkSync(join(directory, name));
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
		}
	}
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

console.log("✓ Chrome started on :9222 (" + chromePath + ")");
