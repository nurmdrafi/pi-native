// Bridge core: one chrome-devtools-mcp connection per bridge lifetime (ONE
// Chrome Allow-dialog), line-JSON over a unix socket. Importable so tests can
// run it on a temp socket against a stub MCP child (MCP_BIN).
//
// Protocol (one JSON request per line, replies in arrival order):
//   { tool, args }   tool call; see route() for the convenience and guard rails
//   { tool: "__list__" }  tools/list
//   { quit: true } | "__quit__"  reply { ok: true }, close, kill the child
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { accessLevel, matchingLocalPageIds, pageOrigin, webOrigin } from './access.mjs';
import { pageWorkflow } from './page-workflow.mjs';
import { findElements, parseFind } from './find-elements.mjs';
import { parseProbes, probePage } from './probe.mjs';
import { parseNetworkQuery, summarizeNetwork } from './network-summary.mjs';
import { parseRegion, summarizeRegion } from './region-snapshot.mjs';

const DEFAULT_BIN = path.join(
  import.meta.dirname,
  'node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js',
);

/** Chrome writes DevToolsActivePort into its user-data-dir once remote
 *  debugging is enabled at chrome://inspect (Chrome 136+ ignores debug flags
 *  on the default dir). Platform paths: rules/portability.md. */
export function resolveActivePortFile(env = process.env) {
  if (env.CHROME_USER_DATA_DIR) return path.join(env.CHROME_USER_DATA_DIR, 'DevToolsActivePort');
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library/Application Support/Google/Chrome/DevToolsActivePort');
  }
  if (process.platform === 'win32') {
    return path.join(env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Google/Chrome/User Data/DevToolsActivePort');
  }
  return path.join(os.homedir(), '.config/google-chrome/DevToolsActivePort');
}

export function chromeIsArmed(env = process.env) {
  return fs.existsSync(resolveActivePortFile(env));
}

/** The bridge socket: BROWSER_BRIDGE_SOCK overrides the in-tree default
 *  (tests run the browser tool against a temp socket). */
export function bridgeSocketPath(env = process.env) {
  return env.BROWSER_BRIDGE_SOCK || path.join(import.meta.dirname, 'bridge.sock');
}

function socketInUse(sockPath) {
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(sockPath);
    conn.once('connect', () => { conn.end(); resolve(true); });
    conn.once('error', (err) => {
      if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') resolve(false);
      else reject(err);
    });
  });
}

function isChromeProfileAccessError(text) {
  return /Could not read DevToolsActivePort/i.test(text) && /\b(?:EPERM|EACCES)\b|permission denied/i.test(text);
}

const PAGE_COMMANDS = new Set(['new_page', 'navigate_page', 'select_page', 'close_page', 'handle_dialog']);
const PAGE_INVENTORY = /^## (?:Pages|Opened pages|Extension Pages|Extension Service Workers)\s*$/i;

/** MCP appends window-wide page inventories to page command responses, even
 * for scoped sessions. Keep operation status and the owned id, not that list. */
function scopedPageReply(tool, reply) {
  if (!PAGE_COMMANDS.has(tool) || reply.error) return reply;
  const lines = [];
  for (const line of reply.text?.split('\n') ?? []) {
    // Operation status precedes the inventory. Do not resume after a
    // heading: a page title can contain line breaks and look like one.
    if (PAGE_INVENTORY.test(line)) break;
    lines.push(line);
  }
  const { pages, openedPages, extensionPages, extensionServiceWorkers, ...metadata } = reply.structured ?? {};
  // MCP's structured message repeats the operation status already in text.
  if (typeof metadata.message === 'string' && lines.includes(metadata.message)) delete metadata.message;
  return {
    ...reply,
    text: lines.join('\n').trim() || (reply.isError ? 'Chrome reported a page command error.' : 'Chrome page command completed.'),
    structured: Object.keys(metadata).length ? metadata : undefined,
  };
}

const NOT_OWNED = 'not-owned';
const REMEDY = 'pass takeover:true only when the user asked for that tab';

// Fixed, read-only probe. No page copy, URLs, form values, or screenshot payload.
async function inspectPage(waitForReadyMs = 0) {
  if (waitForReadyMs && document.readyState === 'loading') {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        document.removeEventListener('readystatechange', onReady);
        resolve();
      };
      const onReady = () => { if (document.readyState !== 'loading') finish(); };
      const timer = setTimeout(finish, waitForReadyMs);
      document.addEventListener('readystatechange', onReady);
    });
  }
  const root = document.documentElement;
  const scroller = document.scrollingElement ?? root;
  let observedHttpStatuses = 0;
  let observedHttpErrors = 0;
  for (const { responseStatus } of performance.getEntriesByType('resource')) {
    if (responseStatus > 0) {
      observedHttpStatuses++;
      if (responseStatus >= 400) observedHttpErrors++;
    }
  }
  return {
    ready: document.readyState,
    viewport: [innerWidth, innerHeight],
    horizontalOverflow: Math.max(0, root.scrollWidth - root.clientWidth),
    verticalScroll: [
      Math.max(0, Math.round(scroller.scrollTop)),
      Math.max(0, scroller.scrollHeight - scroller.clientHeight),
    ],
    focusedTag: (document.activeElement?.localName ?? '').slice(0, 40),
    observedHttpErrors,
    observedHttpStatuses,
  };
}

/** Page id out of a new_page reply: structuredContent first, then the text. */
export function extractPageId(reply) {
  const sc = reply?.structured;
  if (sc?.pageId != null) return Number(sc.pageId);
  const selected = Array.isArray(sc?.pages) ? sc.pages.find((page) => page?.selected === true) : undefined;
  if (Number.isSafeInteger(selected?.id)) return selected.id;
  const text = reply?.text ?? '';
  const m = /^[ \t]*(\d+):[^\r\n]* \[selected\](?: (?:isolatedContext|webauthn)=[^\r\n]+)?[ \t]*\r?$/m.exec(text)
    ?? /^Created new page with id (\d+)\s*$/i.exec(text);
  return m ? Number(m[1]) : null;
}

const withTimeout = (promise, ms, code) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error(code), { code })), ms);
    promise.then((v) => (clearTimeout(t), resolve(v)), (e) => (clearTimeout(t), reject(e)));
  });

/**
 * createBridge({ sockPath, mcpBin, timeoutMs, pendingMs, errFile })
 *   timeoutMs  per tool request once a call has succeeded (default 300 s)
 *   pendingMs  requests before the first successful reply (default 60 s): the
 *              Chrome Allow-dialog window; expiry -> { error: "allow-pending" }
 */
export function createBridge({
  sockPath,
  mcpBin = process.env.MCP_BIN || DEFAULT_BIN,
  timeoutMs = 300_000,
  pendingMs = 60_000,
  errFile,
  args = ['--autoConnect', '--channel=stable'],
} = {}) {
  // The bundled MCP omits structured output by default. Enable it for
  // region extraction only; do not duplicate raw data in existing replies.
  const bundled = mcpBin === DEFAULT_BIN;
  const launchArgs = bundled ? [...args, '--experimentalStructuredContent'] : args;
  let proc, buf = '', id = 0, initialized = false, connectedOnce = false, server, closed = false;
  const pending = new Map();
  const owned = new Set();
  const leases = new Map();
  let chain = Promise.resolve();
  const enqueue = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  function resetChild() {
    proc = undefined;
    initialized = connectedOnce = false;
    owned.clear();
    leases.clear();
    for (const r of pending.values()) r({ error: { message: 'mcp-server-exited' } });
    pending.clear();
  }

  function killChild() {
    const child = proc;
    resetChild();
    if (child?.exitCode === null) child.kill('SIGTERM');
  }

  function startServer() {
    const child = spawn(process.execPath, [mcpBin, ...launchArgs], { stdio: ['pipe', 'pipe', errFile ? 'pipe' : 'inherit'] });
    proc = child;
    buf = '';
    child.stdout.on('data', (d) => { if (proc === child) onChunk(d); });
    child.stderr?.on('data', (d) => { try { fs.appendFileSync(errFile, d, { mode: 0o600 }); } catch {} });
    child.on('exit', () => { if (proc === child) resetChild(); });
    const broken = () => { if (proc === child) killChild(); };
    child.on('error', broken);
    child.stdin.on('error', broken);
  }

  function onChunk(d) {
    buf += d.toString();
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id != null) pending.get(msg.id)?.(msg);
      } catch {}
    }
  }

  const send = (method, params, ms, signal) =>
    new Promise((resolve) => {
      if (signal?.aborted) { resolve({ error: { message: 'browser-wait-cancelled' } }); return; }
      const mid = ++id;
      const child = proc;
      const finish = (msg) => {
        if (!pending.delete(mid)) return;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        resolve(msg);
      };
      const cancel = (message) => {
        if (!pending.has(mid)) return;
        if (signal && child === proc && child.stdin.writable) {
          child.stdin.write(JSON.stringify({
            jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: mid },
          }) + '\n');
        }
        finish({ error: { message } });
      };
      const abort = () => cancel('browser-wait-cancelled');
      const timer = setTimeout(() => cancel('timeout'), ms);
      pending.set(mid, finish);
      signal?.addEventListener('abort', abort, { once: true });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: mid, method, params }) + '\n');
    });

  // Socket requests run through a single queue, so no shared handshake promise is needed.
  async function ensureInit() {
    if (!proc) startServer();
    if (initialized) return;
    const child = proc;
    const init = await send('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: { roots: { listChanged: false } },
      clientInfo: { name: 'cdp-bridge', version: '0.2.0' },
    }, pendingMs);
    const code = proc !== child ? 'mcp-server-exited' : init.error || !init.result?.serverInfo ? 'allow-pending' : undefined;
    if (code) throw Object.assign(new Error(code), { code });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    initialized = true;
  }

  async function callTool(name, args, { structured = false, signal } = {}) {
    await ensureInit();
    const res = await send('tools/call', { name, arguments: args }, connectedOnce ? timeoutMs : pendingMs, signal);
    if (res.error) {
      const message = res.error.message || 'mcp-error';
      const code = isChromeProfileAccessError(message) ? 'chrome-profile-access-denied' : message;
      throw Object.assign(new Error(code), { code });
    }
    const content = res.result?.content || [];
    const reply = {
      isError: !!res.result?.isError,
      text: content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'),
      images: content.filter((c) => c.type === 'image').map((c) => ({ mimeType: c.mimeType, data: c.data })),
      structured: !bundled || structured ? res.result?.structuredContent : undefined,
    };
    if (reply.isError && isChromeProfileAccessError(reply.text)) {
      const code = 'chrome-profile-access-denied';
      throw Object.assign(new Error(code), { code });
    }
    connectedOnce = true;
    return reply;
  }

  async function inspect({ pageId, waitForReadyMs = 0 }) {
    if (!Number.isInteger(waitForReadyMs) || waitForReadyMs < 0 || waitForReadyMs > 5000) {
      return { error: 'invalid-readiness-timeout', remedy: 'use waitForReadyMs from 0 through 5000' };
    }
    return callTool('evaluate_script', {
      pageId, waitForStableDom: false,
      function: `() => (${inspectPage.toString()})(${waitForReadyMs})`,
    });
  }

  function isTextDeadline(reply) {
    return reply.isError && /^(?:Error: )?Timed out after waiting \d+ms\. Text matching is case-sensitive\./.test(reply.text ?? '');
  }

  async function waitForBrowserText(pageId, text, waitMs, signal, verifyOrigin, structured = false) {
    // MCP acknowledges cancellation but Chrome's exclusive tab-list check
    // can still need to wait for the current page tool to finish. Use bounded
    // native waits so one cancelled read cannot hold that queue for seconds.
    const deadline = performance.now() + waitMs;
    let remaining = waitMs;
    for (;;) {
      const reply = await callTool('wait_for', {
        pageId, text: [text], timeout: Math.min(750, remaining), visible: true,
      }, { signal, structured });
      remaining = Math.ceil(deadline - performance.now());
      if (verifyOrigin && (!reply.isError || (isTextDeadline(reply) && remaining > 0))) {
        if (!await verifyOrigin()) throw Object.assign(new Error('browser-origin-changed'), { code: 'browser-origin-changed' });
        remaining = Math.ceil(deadline - performance.now());
      }
      if (!isTextDeadline(reply) || remaining <= 0) return reply;
    }
  }

  async function find(args, signal, verifyOrigin) {
    const { pageId } = args;
    const criteria = parseFind(args);
    if (criteria.error) return criteria;
    // Both paths return a fresh snapshot. A bounded text wait also supplies
    // fresh UIDs, so no second snapshot or repeated model polling is needed.
    const reply = criteria.waitMs
      ? await waitForBrowserText(pageId, criteria.label, criteria.waitMs, signal, verifyOrigin, true)
      : await callTool('take_snapshot', { pageId, verbose: false }, { structured: true });
    return reply.isError ? reply : findElements(reply.structured?.snapshot ?? reply.text ?? '', criteria);
  }

  function validTextWait(text, waitMs) {
    return typeof text === 'string' && text.trim() && text.length <= 120 && !/[\x00-\x1f\x7f]/.test(text) &&
      Number.isSafeInteger(waitMs) && waitMs >= 1 && waitMs <= 5000;
  }

  async function waitForVisibleText(args, signal, verifyOrigin) {
    const { pageId, text, waitMs = 3000, ...extra } = args;
    if (!validTextWait(text, waitMs) || Object.keys(extra).length) {
      return { error: 'invalid-browser-wait', remedy: 'provide text (1–120 characters) and optional waitMs from 1 through 5000' };
    }
    const reply = await waitForBrowserText(pageId, text, waitMs, signal, verifyOrigin);
    if (!reply.isError) return { text: 'Visible text found.' };
    // A text deadline is a negative observation, not a bridge, dialog, or
    // attachment failure. Preserve other errors and never expose the snapshot.
    if (isTextDeadline(reply)) {
      return { text: 'Visible text not found before timeout.' };
    }
    return reply;
  }

  function hasClickConfirmation(args) {
    return Object.hasOwn(args, 'expectText') || Object.hasOwn(args, 'expectNewText') || Object.hasOwn(args, 'afterFind');
  }

  // A single routine click followed by one bounded, same-tab read. Do not
  // return any observation if a redirect or lease loss is detected.
  async function clickAndFind(args, signal, verifyOrigin) {
    const { pageId, uid, afterFind, includeSnapshot, dblClick, ...extra } = args;
    const invalid = { error: 'invalid-click-after-find', remedy: 'use uid and afterFind: {text, role?, exact?, within?}; no pageId, waitMs, snapshot, double click or other confirmation inside afterFind' };
    if (typeof uid !== 'string' || !/^\d+_\d+$/.test(uid) || uid.length > 32 ||
        (includeSnapshot !== undefined && includeSnapshot !== false) || (dblClick !== undefined && dblClick !== false) ||
        Object.keys(extra).length || !afterFind || typeof afterFind !== 'object' || Array.isArray(afterFind) ||
        Object.keys(afterFind).some(key => !['text', 'role', 'exact', 'within'].includes(key)) || parseFind(afterFind).error) return invalid;
    if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
    if (!await verifyOrigin()) return { error: 'browser-origin-changed' };
    if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
    const clicked = await callTool('click', { pageId, uid, includeSnapshot: false });
    if (clicked.isError) return clicked;
    const changed = { text: 'Clicked once. Lookup stopped because the tab changed origin or closed. Do not click again without checking the outcome.' };
    const unknown = { text: 'Clicked once. Lookup did not complete. Inspect the outcome before retrying; no click was replayed.' };
    try {
      if (signal?.aborted) return unknown;
      if (!await verifyOrigin()) return changed;
      if (signal?.aborted) return unknown;
      const observed = await find({ pageId, ...afterFind }, signal, verifyOrigin);
      if (!await verifyOrigin()) return changed;
      if (signal?.aborted || observed.isError || observed.error) return unknown;
      return { text: `Clicked once. ${observed.text}` };
    } catch {
      return unknown;
    }
  }

  async function clickAndCheck(args, signal, verifyOrigin) {
    if (Object.hasOwn(args, 'afterFind')) return clickAndFind(args, signal, verifyOrigin);
    const { pageId, uid, expectText, expectNewText = false, waitMs = 3000, includeSnapshot, dblClick, ...extra } = args;
    if (typeof expectNewText !== 'boolean' || !validTextWait(expectText, waitMs) || typeof uid !== 'string' || !/^\d+_\d+$/.test(uid) ||
        uid.length > 32 || (includeSnapshot !== undefined && includeSnapshot !== false) ||
        (dblClick !== undefined && dblClick !== false) || Object.keys(extra).length) {
      return { error: 'invalid-click-confirmation', remedy: 'use uid, expectText (1–120 characters), and optional expectNewText (boolean) and waitMs (1–5000) for a single click' };
    }
    if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
    if (expectNewText) {
      // Use the same visible-text matcher as the confirmation. A successful
      // precheck stops here; a timeout leaves Chrome's original UID intact.
      try {
        const before = await callTool('wait_for', {
          pageId, text: [expectText], timeout: 250, visible: true,
        }, { signal });
        if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
        if (!await verifyOrigin()) return { error: 'browser-origin-changed' };
        if (!before.isError) return { text: 'No click sent. Expected text is already visible.' };
        if (!isTextDeadline(before)) return { text: 'No click sent. Could not check whether the expected text was already visible.' };
      } catch {
        if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
        return { text: 'No click sent. Could not check whether the expected text was already visible.' };
      }
      if (signal?.aborted) return { error: 'browser-action-cancelled-before-dispatch' };
    }
    // Do not cancel or replay a dispatched click. A failed or timed-out
    // confirmation is not evidence that the click failed.
    const clicked = await callTool('click', { pageId, uid, includeSnapshot: false });
    if (clicked.isError) return clicked;
    const changed = { text: 'Clicked once. Confirmation stopped because the tab changed origin or closed. Do not click again without checking the outcome.' };
    try {
      if (!await verifyOrigin()) return changed;
      const observed = await waitForBrowserText(pageId, expectText, waitMs, signal, verifyOrigin);
      if (!observed.isError) return { text: expectNewText
        ? 'Clicked once. Expected text was not observed before the click and is visible now.'
        : 'Clicked once. Expected text is visible.' };
      if (isTextDeadline(observed)) return { text: 'Clicked once. Expected text was not visible before timeout. Check the outcome before retrying.' };
    } catch (error) {
      if (error.code === 'browser-origin-changed') return changed;
    }
    return { text: 'Clicked once. Could not verify the outcome. Inspect the tab before retrying.' };
  }

  async function region(args) {
    const query = parseRegion(args);
    if (!query) return { error: 'invalid-browser-region' };
    const reply = await callTool('take_snapshot', { pageId: args.pageId, verbose: false }, { structured: true });
    return reply.isError ? reply : summarizeRegion(reply.structured?.snapshot, query);
  }

  async function probe({ pageId, checks, ...extra }) {
    const bounded = Object.keys(extra).length ? undefined : parseProbes(checks);
    if (!bounded) return { error: 'invalid-browser-probe', remedy: 'provide 1–6 checks with kind, selector and text only for textIncludes' };
    return callTool('evaluate_script', {
      pageId, waitForStableDom: false,
      function: `() => (${probePage.toString()})(${JSON.stringify(bounded)})`,
    });
  }

  async function networkSummary(args) {
    const query = parseNetworkQuery(args);
    if (!query) return { error: 'invalid-browser-network-query' };
    const reply = await callTool('list_network_requests', query.upstream);
    return reply.isError ? reply : summarizeNetwork(reply, query);
  }

  async function listTools(name) {
    if (name !== undefined && (typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(name))) {
      return { error: 'invalid-browser-tool-name', remedy: 'pass one exact MCP tool name' };
    }
    await ensureInit();
    const res = await send('tools/list', {}, connectedOnce ? timeoutMs : pendingMs);
    if (res.error) throw Object.assign(new Error(res.error.message || 'mcp-error'), { code: res.error.message || 'mcp-error' });
    connectedOnce = true;
    const tools = res.result?.tools ?? [];
    if (name === undefined) return { tools };
    const tool = tools.find((candidate) => candidate.name === name);
    return tool ? { tools: [tool] } : { error: 'browser-tool-not-found', remedy: 'check the installed Chrome tool catalog' };
  }

  /** The tool request after the guard rails. */
  async function route({ tool, args = {}, access }, signal) {
    if (tool === '__workflow__' && !access) {
      const { pageId, origin, action, property, value } = args;
      if (!Number.isSafeInteger(pageId) || typeof origin !== 'string' || webOrigin(origin) !== origin ||
        !['pick', 'target', 'selection', 'style', 'undo', 'record', 'stop'].includes(action)) return { error: 'invalid-browser-workflow' };
      if (pageOrigin(await callTool('list_pages', {}), pageId) !== origin) return { error: 'browser-origin-changed' };
      const request = JSON.stringify({ origin, action, property, value });
      return callTool('evaluate_script', {
        pageId, waitForStableDom: false, function: `() => (${pageWorkflow.toString()})(${request})`,
      });
    }
    if (tool === '__release__' && access?.session) {
      leases.delete(access.session);
      return { text: 'Browser session released' };
    }
    if (tool === '__target__') {
      const origin = pageOrigin(await callTool('list_pages', {}), args.pageId);
      if (access?.session && leases.get(access.session)?.get(args.pageId) !== origin) return { error: 'browser-tab-not-granted' };
      return origin ? { text: origin } : { error: 'browser-origin-unavailable' };
    }
    if (access?.session) {
      const level = accessLevel(tool, args);
      if (tool === 'list_pages') {
        const granted = leases.get(access.session);
        return { text: granted?.size ? [...granted].map(([id, origin]) => `${id}: ${origin}`).join('\n') : 'No tabs available to this session. Use a new task tab or ask the operator to grant a tab.' };
      }
      if (tool === '__local_targets__' || tool === '__reuse_local__') {
        const matches = matchingLocalPageIds(await callTool('list_pages', {}), args.url);
        const origin = webOrigin(args.url);
        if (tool === '__local_targets__') {
          const existing = leases.get(access.session);
          return { text: matches.map((id) => `${id} ${existing?.get(id) === origin ? 'granted' : 'available'}`).join('\n') };
        }
        if (!origin || origin !== access.origin || !matches.includes(args.pageId)) return { error: 'browser-local-tab-changed' };
        if (!leases.has(access.session)) leases.set(access.session, new Map());
        leases.get(access.session).set(args.pageId, origin);
        return {
          text: `Reused tab ${args.pageId} at ${origin} without navigating or reloading it.`,
          structured: { ownedPage: args.pageId, reused: true },
        };
      }
      if (tool === '__grant__') {
        const origin = pageOrigin(await callTool('list_pages', {}), args.pageId);
        if (!origin || origin !== access.origin) return { error: 'browser-origin-changed' };
        if (!leases.has(access.session)) leases.set(access.session, new Map());
        leases.get(access.session).set(args.pageId, origin);
        return { text: 'Tab access granted' };
      }
      if (level === 'blocked') return { error: 'browser-operation-unavailable' };
      if (level === 'open') {
        const origin = webOrigin(args.url);
        if (!origin || origin !== access.origin) return { error: 'browser-origin-not-approved' };
        const reply = await route({ tool, args });
        const pageId = reply.structured?.ownedPage;
        if (!reply.isError && Number.isSafeInteger(pageId)) {
          if (!leases.has(access.session)) leases.set(access.session, new Map());
          leases.get(access.session).set(pageId, origin);
        }
        return scopedPageReply(tool, reply);
      }
      if (level !== 'catalog') {
        const sessionLeases = leases.get(access.session);
        const leasedOrigin = sessionLeases?.get(args.pageId);
        if (!leasedOrigin) return { error: 'browser-tab-not-granted' };
        const current = pageOrigin(await callTool('list_pages', {}), args.pageId);
        if (leases.get(access.session) !== sessionLeases || !current || current !== leasedOrigin) return { error: 'browser-origin-changed' };
        if (level !== 'inspect' && (access.level !== level || access.origin !== current)) return { error: 'browser-action-not-approved' };
        if (tool === 'navigate_page' && args.url != null && (!access.destination || webOrigin(args.url) !== access.destination)) {
          return { error: 'browser-origin-not-approved' };
        }
        const verifyOrigin = async () => {
          const live = pageOrigin(await callTool('list_pages', {}), args.pageId);
          return leases.get(access.session) === sessionLeases && sessionLeases.get(args.pageId) === leasedOrigin && live === leasedOrigin;
        };
        const reply = tool === '__inspect__'
          ? await inspect(args)
          : tool === '__find__' ? await find(args, signal, verifyOrigin)
            : tool === '__region__' ? await region(args)
              : tool === '__wait__' ? await waitForVisibleText(args, signal, verifyOrigin)
                : tool === '__probe__' ? await probe(args)
                  : tool === '__network__' ? await networkSummary(args)
                    : tool === 'click' && hasClickConfirmation(args) ? await clickAndCheck(args, signal, verifyOrigin)
                      : await route({ tool, args: { ...args, takeover: true } }, signal);
        if (!reply.isError && tool === 'close_page') sessionLeases.delete(args.pageId);
        if (!reply.isError && tool === 'navigate_page' && args.url) sessionLeases.set(args.pageId, webOrigin(args.url));
        return scopedPageReply(tool, reply);
      }
    }
    const { takeover, ...rest } = args ?? {};
    if (tool === '__list__') return listTools(args.name);
    if (tool === '__probe__' || tool === '__network__' || (tool === 'click' && hasClickConfirmation(rest))) {
      return { error: 'browser-action-not-approved' };
    }
    if (tool === '__inspect__' || tool === '__find__' || tool === '__region__' || tool === '__wait__') {
      const { pageId } = rest;
      if (!Number.isSafeInteger(pageId) || pageId < 1) {
        return { error: 'invalid-page-id', remedy: 'pass the numeric ownedPage from a new task tab' };
      }
      if (!owned.has(pageId)) return { error: NOT_OWNED, remedy: 'inspection requires a task-owned tab' };
      if (tool === '__find__') return find(rest, signal);
      if (tool === '__region__') return region(rest);
      if (tool === '__wait__') return waitForVisibleText(rest, signal);
      return inspect(rest);
    }

    if (tool === 'navigate_page' && rest.pageId == null) {
      // Convenience: a new tab is the default action (foreground protection).
      const created = await callTool('new_page', { url: 'about:blank' });
      if (created.isError) return created;
      const pageId = extractPageId(created);
      if (pageId == null) return { ...created, error: 'new-page-unparsed' };
      owned.add(pageId);
      const reply = await callTool('navigate_page', { ...rest, pageId });
      return { ...reply, structured: { ...(reply.structured ?? {}), ownedPage: pageId } };
    }

    if ((tool === 'navigate_page' || tool === 'close_page') && rest.pageId != null && !owned.has(Number(rest.pageId)) && takeover !== true) {
      return { error: NOT_OWNED, remedy: REMEDY };
    }

    const reply = await callTool(tool, rest, { signal: tool === 'wait_for' ? signal : undefined });
    if (tool === 'new_page' && !reply.isError) {
      const pageId = extractPageId(reply);
      if (pageId == null) return { ...reply, error: 'new-page-unparsed' };
      owned.add(pageId);
      reply.structured = { ...(reply.structured ?? {}), ownedPage: pageId };
    }
    if (tool === 'list_pages') {
      const ids = [...owned];
      reply.text = `${reply.text}\nowned pages: ${JSON.stringify(ids)}`;
      reply.structured = { ...(reply.structured ?? {}), owned: ids };
    }
    if (tool === 'close_page' && rest.pageId != null && !reply.isError) owned.delete(Number(rest.pageId));
    return reply;
  }

  async function handle(conn, line, signal) {
    if (line === '__quit__') return 'quit';
    let reply;
    try {
      const req = JSON.parse(line);
      if (req.quit) return 'quit';
      reply = await route(req, signal);
    } catch (e) {
      reply = { error: e.code || String(e.message || e) };
    }
    if (!conn.destroyed && !conn.readableEnded) conn.write(JSON.stringify(reply) + '\n');
  }

  const api = {
    sockPath,
    owned,
    async listen() {
      // Hold the lock across the stale-socket check and bind, not for the bridge lifetime.
      const lock = `${sockPath}.startup`;
      const inUse = () => Object.assign(new Error(`Bridge is running or starting at ${sockPath}`), { code: 'EADDRINUSE' });
      try { fs.mkdirSync(lock, { mode: 0o700 }); }
      catch (err) { if (err.code === 'EEXIST') throw inUse(); throw err; }
      try {
        const entry = fs.lstatSync(sockPath, { throwIfNoEntry: false });
        if (entry && (!entry.isSocket() || await socketInUse(sockPath))) throw inUse();
        if (entry) {
          try { fs.unlinkSync(sockPath); } catch (err) { if (err.code !== 'ENOENT') throw err; }
        }
        server = net.createServer((conn) => {
          conn.setEncoding('utf8');
          const disconnect = new AbortController();
          conn.once('close', () => disconnect.abort());
          let cbuf = '';
          conn.on('error', () => {});
          conn.on('data', (chunk) => {
            cbuf += chunk;
            let nl;
            while ((nl = cbuf.indexOf('\n')) >= 0) {
              const line = cbuf.slice(0, nl).trim();
              cbuf = cbuf.slice(nl + 1);
              if (!line) continue;
              enqueue(async () => {
                // Pi closes its socket when cancelling. A request that has
                // not started must not run after its caller has gone away.
                if (conn.destroyed || conn.readableEnded) return;
                const r = await handle(conn, line, disconnect.signal);
                if (r === 'quit') { conn.write(JSON.stringify({ ok: true }) + '\n'); conn.end(); api.close(); }
              });
            }
          });
        });
        await new Promise((resolve, reject) => {
          server.once('error', reject);
          server.listen(sockPath, () => { server.removeListener('error', reject); resolve(); });
        });
        try { fs.chmodSync(sockPath, 0o600); } catch (err) { server.close(); throw err; }
      } finally {
        fs.rmdirSync(lock);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      server?.close();
      killChild();
    },
    /** Test affordance: the child died (Chrome restarted). */
    __dropChild() { killChild(); },
  };
  return api;
}
