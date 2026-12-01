// Headless Chrome through the DevTools protocol with no dependencies (Node >= 22
// ships a global WebSocket): loads a page and runs a probe with real input.
//   node cdp-check.mjs --page <file-or-url> --probe <probe.mjs> [--window 1440,900] [--chrome <path>] [--profile <dir>]
// The probe exports `export default async function probe(api) {}`; see references/harness-recipe.md.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const page = arg('page');
const probePath = arg('probe');
if (!page || !probePath) {
  console.error('usage: cdp-check.mjs --page <file-or-url> --probe <probe.mjs> [--window 1440,900] [--chrome <path>] [--profile <dir>]');
  process.exit(2);
}

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];
const chrome = arg('chrome', process.env.CHROME_PATH) || CHROME_CANDIDATES.find((c) => existsSync(c)) || 'google-chrome';
const [width, height] = arg('window', '1440,900').split(',').map(Number);
const profile = path.resolve(arg('profile', path.join(os.tmpdir(), 'cdp-check-profile')));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const proc = spawn(chrome, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', `--window-size=${width},${height}`,
  '--disable-smooth-scrolling', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const pending = new Map();
const waiters = new Set();
let ws;
let seq = 0;
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject, method });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

// Measurements that only a real engine can answer: the element's box, its
// scroll metrics and the overflow/min-width chain up to <html>.
const MEASURE = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return { error: 'not found: ' + ${JSON.stringify(selector)} };
  const chain = [];
  let node = el;
  while (node && node !== document.documentElement) {
    const cs = getComputedStyle(node); const r = node.getBoundingClientRect();
    chain.push({ el: node.tagName.toLowerCase() + (node.className ? '.' + String(node.className).split(' ').slice(0, 2).join('.') : ''),
      x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
      sw: node.scrollWidth, cw: node.clientWidth, sh: node.scrollHeight, ch: node.clientHeight,
      ox: cs.overflowX, oy: cs.overflowY, minW: cs.minWidth, disp: cs.display, sl: node.scrollLeft, st: node.scrollTop });
    node = node.parentElement;
  }
  const rect = el.getBoundingClientRect();
  return { sw: el.scrollWidth, cw: el.clientWidth, ow: el.offsetWidth, oh: el.offsetHeight, ch: el.clientHeight,
    sl: el.scrollLeft, st: el.scrollTop,
    rect: { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) },
    children: [...el.children].map((c) => Math.round(c.getBoundingClientRect().width)), chain };
})()`;

const printMeasure = (m) => {
  if (m.error) { console.log(m.error); return m; }
  console.log(JSON.stringify({ ...m, chain: undefined }));
  console.log('children:', m.children.join(' '));
  for (const c of m.chain) {
    console.log(`  ${c.el.padEnd(28)} x=${String(c.x).padStart(5)} w=${String(c.w).padStart(5)} sw=${String(c.sw).padStart(5)} cw=${String(c.cw).padStart(5)} ox=${c.ox.padEnd(7)} oy=${c.oy.padEnd(7)} minW=${c.minW.padEnd(6)} disp=${c.disp.padEnd(6)} sl=${c.sl} st=${c.st}`);
  }
  return m;
};

try {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not announce a DevTools endpoint:\n${buf}`)), 15000);
    proc.stderr.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome exited (${code}):\n${buf}`)); });
  });
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${p.method}: ${JSON.stringify(msg.error)}`));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') console.error('PAGE EXCEPTION:', JSON.stringify(msg.params.exceptionDetails).slice(0, 600));
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      console.error(`PAGE console.${msg.params.type}:`, msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
    }
    waiters.forEach((fn) => fn(msg));
  };

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cmd = (method, params) => send(method, params, sessionId);
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.bringToFront');
  await cmd('Emulation.setFocusEmulationEnabled', { enabled: true });
  const loaded = new Promise((resolve) => waiters.add((msg) => { if (msg.method === 'Page.loadEventFired') resolve(); }));
  await cmd('Page.navigate', { url: /^[a-z][a-z0-9+.-]*:/i.test(page) ? page : pathToFileURL(path.resolve(page)).href });
  await loaded;

  const evaluate = async (expression) => {
    const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  };
  const mouse = (type, x, y, extra) => cmd('Input.dispatchMouseEvent', { type, x, y, modifiers: 0, ...extra });

  const api = {
    evaluate,
    sleep,
    cmd,
    waitFor: async (expression, timeout = 10000, step = 250) => {
      for (const end = Date.now() + timeout; !(await evaluate(expression)); await sleep(step)) {
        if (Date.now() > end) throw new Error(`waitFor timed out: ${expression}`);
      }
    },
    /** { x, y, w, h } of the first match, or null */
    rect: (selector) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`),
    /** Box, scroll metrics, child widths and the overflow chain; logs a table */
    measure: async (selector) => printMeasure(await evaluate(MEASURE(selector))),
    /** Real wheel input; the browser runs listeners and default scrolling like a user's */
    wheel: async (x, y, deltaX, deltaY, settle = 250) => {
      await mouse('mouseMoved', x, y);
      await mouse('mouseWheel', x, y, { deltaX, deltaY });
      await sleep(settle);
    },
    /** Real press-move-release; same coordinates make it a click */
    drag: async (x0, y0, x1, y1, settle = 250) => {
      await mouse('mouseMoved', x0, y0);
      await mouse('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1 });
      await sleep(50);
      await mouse('mouseMoved', x1, y1, { button: 'left', buttons: 1 });
      await sleep(50);
      await mouse('mouseReleased', x1, y1, { button: 'left', buttons: 0, clickCount: 1 });
      await sleep(settle);
    },
    click: (x, y, settle) => api.drag(x, y, x, y, settle),
    /** `String(window.getSelection())` — must stay empty through a drag-to-scroll */
    selection: () => evaluate('String(window.getSelection())'),
  };

  const probe = (await import(pathToFileURL(path.resolve(probePath)).href)).default;
  if (typeof probe !== 'function') throw new Error(`${probePath} must export default async function probe(api)`);
  await probe(api);
} finally {
  try { ws?.close(); } catch { /* already closed */ }
  proc.kill();
}
