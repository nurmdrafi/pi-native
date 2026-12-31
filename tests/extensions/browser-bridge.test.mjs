import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

import { createBridge, extractPageId, resolveActivePortFile } from "../../extensions/chrome-devtools-mcp/bridge-core.mjs";

// Bridge protocol against the stub MCP child: framing, order, __list__, image
// and error passthrough, tab ownership (new tab by default, not-owned refusal,
// takeover stripped), timeouts, allow-pending, child exit and restart, quit.

const STUB = path.join(import.meta.dirname, "../fixtures/stub-chrome-devtools-mcp.mjs");

/** One request over a fresh connection: write a line, read one reply line. */
function ask(sockPath, line) {
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(sockPath);
    conn.setEncoding("utf8");
    let buf = "";
    conn.on("connect", () => conn.write(line + "\n"));
    conn.on("data", (d) => {
      buf += d;
      const nl = buf.indexOf("\n");
      if (nl >= 0) {
        conn.end();
        resolve(JSON.parse(buf.slice(0, nl)));
      }
    });
    conn.on("error", reject);
  });
}

/** N requests pipelined on one connection; resolves with the replies in arrival order. */
function pipeline(sockPath, lines) {
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(sockPath);
    conn.setEncoding("utf8");
    const replies = [];
    let buf = "";
    conn.on("connect", () => conn.write(lines.map((l) => l + "\n").join("")));
    conn.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        replies.push(JSON.parse(buf.slice(0, nl)));
        buf = buf.slice(nl + 1);
        if (replies.length === lines.length) {
          conn.end();
          resolve(replies);
        }
      }
    });
    conn.on("error", reject);
  });
}

async function startBridge(t, { env = {}, ...opts } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "browser-bridge-"));
  const saved = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  const bridge = createBridge({ sockPath: path.join(dir, "bridge.sock"), mcpBin: STUB, errFile: path.join(dir, "err.log"), ...opts });
  await bridge.listen();
  t.after(() => {
    bridge.close();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return bridge;
}

const ownedText = (r) => r.text.split("\n").at(-1);

test("__list__ returns the stub's tool list", async (t) => {
  const b = await startBridge(t);
  const r = await ask(b.sockPath, JSON.stringify({ tool: "__list__" }));
  assert.deepEqual(r.tools.map((x) => x.name), ["list_pages", "new_page", "navigate_page"]);
});

test("__list__ can return one exact tool schema without a catalog dump", async (t) => {
  const b = await startBridge(t);
  const lookup = (name) => ask(b.sockPath, JSON.stringify({ tool: "__list__", args: { name }, access: { session: "catalog-fixture" } }));
  const single = await lookup("navigate_page");
  assert.deepEqual(single.tools.map((x) => x.name), ["navigate_page"]);
  assert.deepEqual(single.tools[0].inputSchema.required, ["pageId"]);
  assert.equal((await lookup("navigate")).error, "browser-tool-not-found");
  assert.equal((await lookup("navigate_page new_page")).error, "invalid-browser-tool-name");
});

test("navigate_page without pageId opens a new tab and records ownership", async (t) => {
  const b = await startBridge(t);
  const r = await ask(b.sockPath, JSON.stringify({ tool: "navigate_page", args: { url: "https://agent.test/" } }));
  assert.equal(r.isError, false);
  assert.match(r.text, /Navigated page 2 to https:\/\/agent\.test\//);
  assert.equal(r.structured.ownedPage, 2);
  assert.deepEqual([...b.owned], [2]);
});

test("compact inspection requires an owned tab and returns only bounded diagnostics", async (t) => {
  const b = await startBridge(t);
  const call = (tool, args) => ask(b.sockPath, JSON.stringify({ tool, args }));
  assert.equal((await call("__inspect__", {})).error, "invalid-page-id");
  assert.equal((await call("__inspect__", { pageId: 1, takeover: true })).error, "not-owned");
  const { structured: { ownedPage } } = await call("new_page", { url: "https://agent.test/" });
  const result = await call("__inspect__", { pageId: ownedPage, function: "throw new Error('override')" });
  assert.equal(result.isError, false);
  assert.ok(Buffer.byteLength(result.text) < 512);
  assert.match(result.text, /"viewport":\[375,640\]/);
  assert.match(result.text, /"horizontalOverflow":25/);
  assert.match(result.text, /"verticalScroll":\[120,560\]/);
  assert.match(result.text, /"observedHttpStatuses":2/);
  assert.match(result.text, /"focusedTag":"button"/);
  assert.match(result.text, /"observedHttpErrors":1/);
  assert.doesNotMatch(result.text, /private|override/);
});

test("compact inspection can wait for readiness within one scoped tool call", async (t) => {
  const b = await startBridge(t, { env: { STUB_LOADING: "transition" } });
  const origin = "https://agent.test";
  const session = "ready-1";
  const opened = await ask(b.sockPath, JSON.stringify({
    tool: "new_page", args: { url: origin }, access: { session, level: "open", origin },
  }));
  const pageId = opened.structured.ownedPage;
  const inspect = (waitForReadyMs, owner = session) => ask(b.sockPath, JSON.stringify({
    tool: "__inspect__", args: { pageId, waitForReadyMs }, access: { session: owner },
  }));
  assert.match((await inspect(0)).text, /"ready":"loading"/);
  assert.match((await inspect(15)).text, /"ready":"interactive"/);
  assert.equal((await inspect(5001)).error, "invalid-readiness-timeout");
  assert.equal((await inspect(15, "other-session")).error, "browser-tab-not-granted");
});

test("known-label lookup refreshes UIDs and exposes only bounded matching rows", async (t) => {
  const b = await startBridge(t, { env: { STUB_LOCATOR_SNAPSHOT: "1", STUB_PAGE_TWO_ORIGIN: "http://localhost:3000" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "http://localhost:3000";
  const session = "locator-fixture";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  assert.equal((await call("__find__", { pageId, text: "save" }, { session: "other" })).error, "browser-tab-not-granted");
  assert.equal((await call("__find__", { pageId, text: "" }, { session })).error, "invalid-browser-lookup");
  const found = await call("__find__", { pageId, text: " Save Changes " }, { session });
  assert.match(found.text, /Matching snapshot elements: 8 of 13/);
  assert.match(found.text, /uid=2_1 button "Save changes"/);
  assert.match(found.text, /uid=2_8 /);
  assert.doesNotMatch(found.text, /uid=2_9 |Private unrelated row|without an ID|replacement character/);
  assert.ok(Buffer.byteLength(found.text) < 1500);
  assert.ok(!found.text.includes('\ufffd'));
  assert.match((await call("__find__", { pageId, text: "no such label" }, { session })).text, /No matching snapshot elements/);
  const exact = await call("__find__", { pageId, text: "Save changes", role: "button", exact: true }, { session });
  assert.match(exact.text, /Matching snapshot elements: 1 of 1/);
  assert.match(exact.text, /uid=2_1 /);
  const delayed = await call("__find__", { pageId, text: "Save changes", role: "button", exact: true, waitMs: 1500 }, { session });
  assert.match(delayed.text, /uid=3_2 button "Save changes"/);
  assert.doesNotMatch(delayed.text, /uid=(2_|3_1|3_3|3_4)/, "no pre-wait IDs, wrong roles, prefixes, or descriptions");
  const partial = await call("__find__", { pageId, text: "Save changes", waitMs: 1500 }, { session });
  assert.match(partial.text, /3 of 3/);
  assert.doesNotMatch(partial.text, /uid=3_4|description|focusable/);
  assert.equal((await call("__find__", { pageId, text: "Save changes", waitMs: 5001 }, { session })).error, "invalid-browser-lookup");
  assert.equal((await call("__find__", { pageId, text: "Save changes", role: "button,link" }, { session })).error, "invalid-browser-lookup");
  assert.equal((await call("__find__", { pageId, text: "Save changes", exact: "true" }, { session })).error, "invalid-browser-lookup");
});

test("click confirmation never repeats a click or reads the redirect destination", async (t) => {
  const b = await startBridge(t, { env: { STUB_CLICK_CHECK: "1", STUB_COMPACT_WAIT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "click-check";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const approval = { session, level: "interact", origin };
  const click = (args) => call("click", { pageId, uid: "99_5", expectText: "Done", ...args }, approval);
  assert.equal((await call("click", { pageId, uid: "99_5", expectText: "Done" })).error, "browser-action-not-approved");
  assert.equal((await click({ includeSnapshot: true })).error, "invalid-click-confirmation");
  assert.equal((await click({ dblClick: true })).error, "invalid-click-confirmation");
  assert.equal((await click({ waitMs: 5001 })).error, "invalid-click-confirmation");
  assert.equal((await click({})).text, "Clicked once. Expected text is visible.");
  assert.match((await click({ expectText: "Hidden", waitMs: 150 })).text, /not visible before timeout/);
  assert.equal((await click({ uid: "99_1" })).isError, true);
  assert.match((await click({ uid: "99_4" })).text, /Confirmation stopped because the tab changed origin/);
  const counts = JSON.parse((await call("__fixture_counts__", {})).text);
  assert.deepEqual(counts, { clickCount: 4, waitCount: 2 });
});

test("combined click and find reduces tool round trips, preserves result and discards cross-origin observation", async (t) => {
  const b = await startBridge(t, { env: { STUB_CLICK_CHECK: "1", STUB_AFTER_FIND: "1", STUB_LOCATOR_SNAPSHOT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "after-find";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const approval = { session, level: "interact", origin };
  const query = { text: "Save changes", role: "button", exact: true };
  const click = (args) => call("click", { pageId, uid: "99_5", afterFind: query, ...args }, approval);
  const counts = async () => JSON.parse((await call("__fixture_counts__", {})).text);
  assert.equal((await call("click", { pageId, uid: "99_5", afterFind: query })).error, "browser-action-not-approved");
  for (const bad of [{ afterFind: { ...query, pageId: 1 } }, { afterFind: { ...query, waitMs: 1 } }, { expectText: "Done" }, { includeSnapshot: true }, { dblClick: true }, { afterFind: {} }, { afterFind: [] }]) {
    assert.equal((await click(bad)).error, "invalid-click-after-find");
  }
  assert.deepEqual(await counts(), { clickCount: 0, waitCount: 0, snapshotCount: 0 });
  // Matched click + known-label observation: 2 model-facing requests vs 1.
  const before = performance.now();
  assert.match((await call("click", { pageId, uid: "99_5" }, approval)).text, /Clicked/);
  const separate = await call("__find__", { pageId, ...query }, { session });
  const separateMs = performance.now() - before;
  const combinedStart = performance.now();
  assert.equal((await click({})).text, `Clicked once. ${separate.text}`);
  const combinedMs = performance.now() - combinedStart;
  assert.deepEqual(await counts(), { clickCount: 2, waitCount: 0, snapshotCount: 2 });
  t.diagnostic(`matched stub: 2 → 1 model-facing calls; same 1 click and 1 snapshot/variant; ${separateMs.toFixed(2)}ms → ${combinedMs.toFixed(2)}ms (single run, not live speed)`);
  assert.match((await click({ afterFind: { text: "no match" } })).text, /^Clicked once. No matching/);
  assert.equal((await click({ uid: "99_1" })).isError, true);
  assert.match((await click({ uid: "99_8" })).text, /Lookup did not complete/);
  const changed = await click({ uid: "99_6" });
  assert.match(changed.text, /changed origin/);
  assert.doesNotMatch(changed.text, /Save changes|uid=2_/);
  assert.deepEqual(await counts(), { clickCount: 6, waitCount: 0, snapshotCount: 5 });
});

test("combined click abort and redirect before read cannot trigger a replay", async (t) => {
  const b = await startBridge(t, { env: { STUB_CLICK_CHECK: "1", STUB_AFTER_FIND: "1", STUB_LOCATOR_SNAPSHOT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "after-find-abort";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const approval = { session, level: "interact", origin };
  const args = { pageId, uid: "99_7", afterFind: { text: "Save changes" } };
  const client = net.createConnection(b.sockPath);
  t.after(() => client.destroy());
  await once(client, "connect");
  client.write(JSON.stringify({ tool: "click", args, access: approval }) + "\n");
  const log = path.join(path.dirname(b.sockPath), "err.log");
  const started = () => fs.existsSync(log) && fs.readFileSync(log, "utf8").includes("fixture click dispatched");
  for (let i = 0; i < 100 && !started(); i++) await delay(10);
  assert.ok(started());
  client.destroy();
  const counts = async () => JSON.parse((await call("__fixture_counts__", {})).text);
  assert.deepEqual(await counts(), { clickCount: 1, waitCount: 0, snapshotCount: 0 });
  const changed = await call("click", { ...args, uid: "99_4" }, approval);
  assert.match(changed.text, /changed origin/);
  assert.deepEqual(await counts(), { clickCount: 2, waitCount: 0, snapshotCount: 0 });
});

test("fresh click confirmation skips stale text and fails closed before dispatch", async (t) => {
  const b = await startBridge(t, { env: { STUB_CLICK_CHECK: "1", STUB_COMPACT_WAIT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "fresh-check";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const approval = { session, level: "interact", origin };
  const click = (expectText, args) => call("click", { pageId, uid: "99_5", expectText, expectNewText: true, ...args }, approval);
  const counts = async () => JSON.parse((await call("__fixture_counts__", {})).text);
  assert.equal((await click(undefined)).error, "invalid-click-confirmation");
  assert.equal((await click("Stale", { expectNewText: "true" })).error, "invalid-click-confirmation");
  assert.equal((await click("Stale")).text, "No click sent. Expected text is already visible.");
  assert.match((await click("Dialog")).text, /^No click sent. Could not check/);
  assert.deepEqual(await counts(), { clickCount: 0, waitCount: 2 });
  assert.match((await click("Fresh")).text, /not observed before the click and is visible now/);
  assert.match((await click("Never", { waitMs: 100 })).text, /not visible before timeout/);
  assert.equal((await click("Origin moved")).error, "browser-origin-changed");
  const finalCounts = await counts();
  assert.equal(finalCounts.clickCount, 2);
  // Polling until the deadline can issue additional waits on slower runners.
  assert.ok(finalCounts.waitCount >= 7);
});

test("compact visible waits preserve tab scoping and distinguish misses from errors", async (t) => {
  const b = await startBridge(t, { env: { STUB_COMPACT_WAIT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "wait-fixture";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const wait = (args, as = session) => call("__wait__", { pageId, ...args }, { session: as });
  assert.equal((await wait({ text: "Done" }, "foreign")).error, "browser-tab-not-granted");
  assert.deepEqual(await wait({ text: "Done" }), { text: "Visible text found." });
  assert.deepEqual(await wait({ text: "Hidden", waitMs: 150 }), { text: "Visible text not found before timeout." });
  assert.equal((await wait({ text: "Done", waitMs: 5001 })).error, "invalid-browser-wait");
  const dialog = await wait({ text: "Dialog" });
  assert.equal(dialog.isError, true);
  assert.equal(dialog.text, "A dialog is open.");
});

test("region snapshots scope fresh controls to one named form", async (t) => {
  const b = await startBridge(t, { env: { STUB_REGION_SNAPSHOT: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test", session = "region-fixture";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const args = { pageId: opened.structured.ownedPage, role: "form" };
  assert.equal((await call("__region__", args, { session: "other" })).error, "browser-tab-not-granted");
  assert.equal((await call("__region__", args, { session })).error, "browser-region-ambiguous");
  assert.equal((await call("__region__", { ...args, name: "Edit" }, { session })).error, "browser-region-not-found");
  const first = await call("__region__", { ...args, name: "edit account" }, { session });
  assert.match(first.text, /10 of 13 controls.*uid=2_5 textbox "Name" \[required\].*offset to 10/s);
  assert.doesNotMatch(first.text, /private|sibling|\ufffd/);
  assert.ok(Buffer.byteLength(first.text) < 2048);
  const second = await call("__region__", { ...args, name: "Edit account", offset: 10 }, { session });
  assert.match(second.text, /3 of 13 controls/);
  assert.doesNotMatch(second.text, /uid=2_5 |More:/);
  const within = { pageId: args.pageId, text: "Do not include sibling", role: "button", within: { role: "form", name: "Sibling form" } };
  const scoped = await call("__find__", within, { session });
  assert.match(scoped.text, /uid=2_21 button "Do not include sibling"/);
  assert.doesNotMatch(scoped.text, /uid=2_5|private value/);
  assert.equal((await call("__find__", within, { session: "other" })).error, "browser-tab-not-granted");
});

test("declarative checks require normal developer approval and return only bounded values", async (t) => {
  const b = await startBridge(t, { env: { STUB_PAGE_TWO_ORIGIN: "https://agent.test" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test";
  const session = "probe-fixture";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const pageId = opened.structured.ownedPage;
  const checks = [
    { selector: ".row", kind: "count" },
    { selector: "#status", kind: "box" },
    { selector: "#status", kind: "textIncludes", text: "Changes saved" },
    { selector: "#status", kind: "visible" },
    { selector: "#missing", kind: "enabled" },
    { selector: "[", kind: "visible" },
  ];
  assert.equal((await call("__probe__", { pageId, checks }, { session })).error, "browser-action-not-approved");
  assert.equal((await call("__probe__", { pageId, checks })).error, "browser-action-not-approved");
  assert.equal((await call("__probe__", { pageId, checks }, { session: "foreign", level: "developer", origin })).error, "browser-tab-not-granted");
  const result = await call("__probe__", { pageId, checks }, { session, level: "developer", origin });
  assert.match(result.text, /\[2,\[1.2,2.5,48.9,23\],true,true,null,\{"error":"unavailable-or-invalid-selector"\}\]/);
  assert.doesNotMatch(result.text, /private fixture text|Changes saved|#status/);
  assert.ok(Buffer.byteLength(result.text) < 200);
  const hit = await call("__probe__", {
    pageId, checks: ["#status", "#blocked", "#offscreen", "#zero", "#missing"].map((selector) => ({ selector, kind: "centerHit" })),
  }, { session, level: "developer", origin });
  assert.ok(hit.text.includes('["target","blocked","offscreen","no-box",null]'));
  const invalid = await call("__probe__", { pageId, checks: [...checks, checks[0]] }, { session, level: "developer", origin });
  assert.equal(invalid.error, "invalid-browser-probe");
  assert.equal((await call("__probe__", { pageId, checks, unknown: true }, { session, level: "developer", origin })).error, "invalid-browser-probe");
});

test("network summary keeps approval, filters bounded pages, and drops private URL parts", async (t) => {
  const b = await startBridge(t);
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test";
  const session = "network-fixture";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  const args = { pageId: opened.structured.ownedPage, resourceTypes: ["fetch", "xhr"], status: "failed", pathIncludes: "/api/" };
  const approval = { session, level: "developer", origin };
  assert.equal((await call("__network__", args)).error, "browser-action-not-approved");
  assert.equal((await call("__network__", args, { session })).error, "browser-action-not-approved");
  assert.equal((await call("__network__", args, { ...approval, session: "foreign" })).error, "browser-tab-not-granted");
  assert.equal((await call("__network__", { ...args, pathIncludes: "?secret" }, approval)).error, "invalid-browser-network-query");
  const first = await call("__network__", args, approval);
  assert.match(first.text, /page 1 only: showing 8 of 11 matches.*pageIdx to 1/s);
  assert.match(first.text, /reqid=7 POST \[net::ERR_FAILED\] \/api\/ticket/);
  assert.doesNotMatch(first.text, /secret|pass@|private\.test|metrics|api\/ok|reqid=19/);
  assert.equal(first.structured, undefined);
  assert.ok(Buffer.byteLength(first.text) < 450);
  const second = await call("__network__", { ...args, pageIdx: 1, status: 404 }, approval);
  assert.match(second.text, /page 2 only: showing 1 of 1 matches.*reqid=55 GET \[404\] \/api\/end/s);
  assert.doesNotMatch(second.text, /secret|More requests/);
  assert.equal((await call("__network__", { ...args, pageIdx: 2 }, approval)).error, "browser-network-page-out-of-range");
});

test("readiness timeout returns current diagnostics instead of a snapshot", async (t) => {
  const b = await startBridge(t, { env: { STUB_LOADING: "stay" } });
  const opened = await ask(b.sockPath, JSON.stringify({ tool: "new_page", args: { url: "https://agent.test" } }));
  const reply = await ask(b.sockPath, JSON.stringify({
    tool: "__inspect__", args: { pageId: opened.structured.ownedPage, waitForReadyMs: 1 },
  }));
  assert.match(reply.text, /"ready":"loading"/);
  assert.match(reply.text, /"horizontalOverflow":25/);
  assert.ok(Buffer.byteLength(reply.text) < 512);
});

test("scoped calls cannot access another session's tabs or reuse an approval at another origin", async (t) => {
  const b = await startBridge(t);
  const invoke = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const session = 'session-one';
  const origin = 'https://agent.test';
  assert.equal((await invoke('new_page', { url: origin }, { session })).error, 'browser-origin-not-approved');
  const created = await invoke('new_page', { url: origin }, { session, origin });
  const pageId = created.structured.ownedPage;
  assert.equal(pageId, 2);
  assert.equal((await invoke('take_snapshot', { pageId }, { session: 'session-two' })).error, 'browser-tab-not-granted');
  assert.equal((await invoke('navigate_page', { pageId, url: 'https://example.com' }, { session })).error, 'browser-action-not-approved');
  assert.match((await invoke('__inspect__', { pageId }, { session })).text, /horizontalOverflow/);
  assert.doesNotMatch((await invoke('list_pages', {}, { session })).text, /example\.com/);
  const navigated = await invoke('navigate_page', { pageId, url: 'https://example.com' }, { session, origin, destination: 'https://example.com', level: 'interact' });
  assert.match(navigated.text, /Navigated page 2/);
  for (const tool of ['take_snapshot', '__find__', '__region__', '__wait__', '__probe__', '__network__']) {
    assert.equal((await invoke(tool, { pageId }, { session, origin, level: 'developer' })).error, 'browser-origin-changed', tool);
  }
});

test("scoped navigation returns the task result, not Chrome's tab inventory", async (t) => {
  const b = await startBridge(t, { env: { STUB_PAGE_INVENTORY: "1" } });
  const call = (tool, args, access) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const origin = "https://agent.test";
  const session = "scoped";
  const opened = await call("new_page", { url: origin }, { session, level: "open", origin });
  assert.equal(opened.structured.ownedPage, 2);
  assert.match(opened.text, /Created task tab/);
  assert.match(opened.text, /## Diagnostic\nCheck active state\./);
  assert.doesNotMatch(JSON.stringify(opened), /unrelated|## Pages|## Extension Service Workers/);
  assert.equal(opened.structured.reconnected, true);

  const next = await call("navigate_page", { pageId: 2, type: "reload" }, { session, level: "interact", origin });
  assert.match(next.text, /Unable to reload.*fixture timeout/);
  assert.doesNotMatch(JSON.stringify(next), /unrelated/);
  const operator = await call("list_pages", {});
  assert.match(operator.text, /unrelated-11/);
  const size = (r) => Buffer.byteLength(r.text) + Buffer.byteLength(JSON.stringify(r.structured));
  const unscoped = await call("new_page", { url: origin });
  console.log("inventory fixture bytes:", size(unscoped), "→", size(opened));
  assert.ok(size(opened) < size(unscoped) / 4);
});

test("structuredContent.pageId is preferred over text parsing", async (t) => {
  const b = await startBridge(t, { env: { STUB_STRUCTURED: "1" } });
  const r = await ask(b.sockPath, JSON.stringify({ tool: "navigate_page", args: { url: "https://a.test/" } }));
  assert.equal(r.structured.ownedPage, 2);
  assert.equal(extractPageId({ text: "no digits", structured: { pageId: 7 } }), 7);
});

test("a tab the bridge did not open needs takeover: true, which is stripped before forwarding", async (t) => {
  const b = await startBridge(t);
  const refused = await ask(b.sockPath, JSON.stringify({ tool: "navigate_page", args: { pageId: 1, url: "https://x.test/" } }));
  assert.equal(refused.error, "not-owned");
  assert.match(refused.remedy, /takeover:true/);

  const taken = await ask(b.sockPath, JSON.stringify({ tool: "navigate_page", args: { pageId: 1, url: "https://x.test/", takeover: true } }));
  assert.equal(taken.isError, false);
  assert.doesNotMatch(taken.text, /takeover/);

  const closed = await ask(b.sockPath, JSON.stringify({ tool: "close_page", args: { pageId: 1 } }));
  assert.equal(closed.error, "not-owned");
});

test("list_pages carries the owned ids; close_page forgets the page", async (t) => {
  const b = await startBridge(t);
  await ask(b.sockPath, JSON.stringify({ tool: "navigate_page", args: { url: "https://agent.test/" } }));
  const listed = await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.equal(ownedText(listed), "owned pages: [2]");
  assert.deepEqual(listed.structured.owned, [2]);
  await ask(b.sockPath, JSON.stringify({ tool: "close_page", args: { pageId: 2 } }));
  const after = await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.equal(ownedText(after), "owned pages: []");
});

test("image and structured content pass through; server errors carry their text", async (t) => {
  const b = await startBridge(t);
  const shot = await ask(b.sockPath, JSON.stringify({ tool: "take_screenshot" }));
  assert.equal(shot.images.length, 1);
  assert.equal(shot.images[0].mimeType, "image/png");
  assert.equal(Buffer.from(shot.images[0].data, "base64").subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(shot.text, "Screenshot captured");

  const err = await ask(b.sockPath, JSON.stringify({ tool: "__error__" }));
  assert.equal(err.isError, true);
  assert.match(err.text, /expected pageId/);

  const unknown = await ask(b.sockPath, JSON.stringify({ tool: "nope" }));
  assert.equal(unknown.isError, true);
  assert.match(unknown.text, /Unknown tool/);
});

test("replies arrive in request order even when pipelined", async (t) => {
  const b = await startBridge(t, { timeoutMs: 10_000 });
  const [a, c] = await pipeline(b.sockPath, [
    JSON.stringify({ tool: "navigate_page", args: { url: "https://one.test/" } }),
    JSON.stringify({ tool: "list_pages" }),
  ]);
  assert.equal(a.structured.ownedPage, 2);
  assert.equal(ownedText(c), "owned pages: [2]");
});

test("disconnect cancels an active read-only wait, not the MCP child or tab", { timeout: 4000 }, async (t) => {
  const b = await startBridge(t, { env: { STUB_CANCEL_WAIT: "1" }, timeoutMs: 10_000 });
  const origin = "https://agent.test", session = "cancel-fixture";
  const call = (tool, args, access = { session }) => ask(b.sockPath, JSON.stringify({ tool, args, access }));
  const opened = await call("new_page", { url: origin }, { session, origin });
  const pageId = opened.structured.ownedPage;
  const client = net.createConnection(b.sockPath);
  t.after(() => client.destroy());
  await once(client, "connect");
  client.write(JSON.stringify({ tool: "__wait__", args: { pageId, text: "Cancel me" }, access: { session } }) + "\n");
  const log = path.join(path.dirname(b.sockPath), "err.log");
  const logged = (text) => fs.existsSync(log) && fs.readFileSync(log, "utf8").includes(text);
  for (let i = 0; i < 100 && !logged("fixture wait entered"); i++) await delay(10);
  assert.ok(logged("fixture wait entered"), "wait actually reached the child");
  const closed = once(client, "close");
  client.destroy();
  await closed;
  const inspection = await call("__inspect__", { pageId });
  assert.match(inspection.text, /horizontalOverflow/);
  assert.ok(logged("fixture wait cancelled"), "only the wait's MCP request received cancellation");
});

test("a disconnected client cannot leave an undispatched tab open queued", async (t) => {
  const b = await startBridge(t, { env: { STUB_SIGNAL_SLOW: "1" }, timeoutMs: 5000 });
  await ask(b.sockPath, '{"tool":"list_pages"}');
  const client = net.createConnection(b.sockPath);
  t.after(() => client.destroy());
  await once(client, "connect");
  client.write('{"tool":"slow"}\n{"tool":"new_page","args":{"url":"https://queued.example"}}\n');
  const log = path.join(path.dirname(b.sockPath), "err.log");
  const started = () => fs.existsSync(log) && fs.readFileSync(log, "utf8").includes("fixture slow started");
  for (let i = 0; i < 100 && !started(); i++) await delay(10);
  assert.ok(started(), "the first request is running, leaving the second queued");
  const closed = once(client, "close");
  client.destroy();
  await closed;
  const barrier = await ask(b.sockPath, '{"tool":"list_pages"}');
  assert.equal(ownedText(barrier), "owned pages: []");
});

test("a request exceeding timeoutMs returns timeout; earlier requests use pendingMs", async (t) => {
  const b = await startBridge(t, { timeoutMs: 200, pendingMs: 5_000 });
  await ask(b.sockPath, JSON.stringify({ tool: "list_pages" })); // first success switches to timeoutMs
  const slow = await ask(b.sockPath, JSON.stringify({ tool: "slow" }));
  assert.equal(slow.error, "timeout");
});

test("no connection within pendingMs reports allow-pending", async (t) => {
  const b = await startBridge(t, { env: { STUB_NO_INIT: "1" }, pendingMs: 300 });
  const r = await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.equal(r.error, "allow-pending");
});

test("initialization can be retried after a timeout", async (t) => {
  const b = await startBridge(t, { env: { STUB_NO_INIT: "once" }, pendingMs: 500 });
  const list = () => ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.equal((await list()).error, "allow-pending");
  assert.deepEqual((await list()).structured?.owned, []);
});

test("the replacement child handshakes and does not inherit tab ownership", async (t) => {
  const b = await startBridge(t);
  const created = await ask(b.sockPath, JSON.stringify({ tool: "new_page" }));
  assert.equal(created.structured.ownedPage, 2);
  const died = await ask(b.sockPath, JSON.stringify({ tool: "exit" }));
  assert.equal(died.error, "mcp-server-exited");
  const reopened = await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.deepEqual(reopened.structured?.owned, []);
  const close = await ask(b.sockPath, JSON.stringify({ tool: "close_page", args: { pageId: 2 } }));
  assert.equal(close.error, "not-owned");
});

test("a competing listener cannot replace the live bridge socket", async (t) => {
  const b = await startBridge(t);
  const competitor = createBridge({ sockPath: b.sockPath });
  t.after(() => competitor.close());
  await assert.rejects(competitor.listen(), { code: "EADDRINUSE" });
  assert.deepEqual((await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }))).structured.owned, []);
});

test("simultaneous starts elect exactly one listener", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-bridge-race-'));
  const sockPath = path.join(dir, 'bridge.sock');
  const bridges = [0, 1].map(() => createBridge({ sockPath, mcpBin: STUB }));
  t.after(() => {
    for (const bridge of bridges) bridge.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const results = await Promise.allSettled(bridges.map((bridge) => bridge.listen()));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'EADDRINUSE');
  assert.deepEqual((await ask(sockPath, JSON.stringify({ tool: 'list_pages' }))).structured.owned, []);
});

test("__quit__ replies ok and closes the socket", async (t) => {
  const b = await startBridge(t);
  const r = await ask(b.sockPath, "__quit__");
  assert.deepEqual(r, { ok: true });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fs.existsSync(b.sockPath), false);
});

test("resolveActivePortFile follows the platform and CHROME_USER_DATA_DIR", () => {
  assert.equal(resolveActivePortFile({ CHROME_USER_DATA_DIR: "/tmp/x" }), path.join("/tmp", "x", "DevToolsActivePort"));
  const home = os.homedir();
  const defaultProfile = process.platform === "darwin"
    ? path.join(home, "Library", "Application Support", "Google", "Chrome")
    : process.platform === "win32"
      ? path.join(home, "AppData", "Local", "Google", "Chrome", "User Data")
      : path.join(home, ".config", "google-chrome");
  assert.equal(resolveActivePortFile({}), path.join(defaultProfile, "DevToolsActivePort"));
});

test("Chrome profile permission errors report one bounded code without a path or owned pages", async (t) => {
  const b = await startBridge(t, { env: { STUB_PORT_DENIED: "1" } });
  const reply = await ask(b.sockPath, JSON.stringify({ tool: "list_pages" }));
  assert.deepEqual(reply, { error: "chrome-profile-access-denied" });
});
