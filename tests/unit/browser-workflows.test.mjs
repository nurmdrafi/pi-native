import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { runInNewContext } from 'node:vm';
import sharp from 'sharp';
import { browserWorkflow } from '../../extensions/chrome-devtools-mcp/workflow.ts';
import { pageWorkflow } from '../../extensions/chrome-devtools-mcp/page-workflow.mjs';
import { localUrl, playwrightDraft, validateStory } from '../../extensions/chrome-devtools-mcp/story.mjs';

const run = promisify(execFile);
const cli = new URL('../../scripts/pi-browser.mjs', import.meta.url).pathname;

test('browser annotation, reversible style and click-only recording share the current document', async () => {
  const origin = 'http://localhost:3000';
  class Element {
    constructor(localName, id = '', parentElement = null) {
      Object.assign(this, { localName, id, parentElement, isConnected: true, children: [], value: 'not a recorded value' });
      const css = new Map([['color', ['blue', 'important']]]);
      this.style = {
        cursor: '',
        getPropertyValue: (key) => css.get(key)?.[0] ?? '',
        getPropertyPriority: (key) => css.get(key)?.[1] ?? '',
        setProperty: (key, value, priority = '') => css.set(key, [value, priority]),
      };
      parentElement?.children.push(this);
    }
    getAttribute(key) { return key === 'data-testid' && this.id ? this.id : null; }
    getBoundingClientRect() { return { x: 5, y: 10, width: 120, height: 42 }; }
    closest() { return this; }
  }
  const documentElement = new Element('html');
  const button = new Element('button', 'save', documentElement);
  const listeners = new Map();
  const window = { addEventListener(name, fn, opts) {
    listeners.set(name, fn);
    opts.signal.addEventListener('abort', () => { if (listeners.get(name) === fn) listeners.delete(name); });
  } };
  const context = {
    window, location: { origin, pathname: '/settings' },
    document: { documentElement, querySelectorAll: () => [button] },
    CSS: { escape: (value) => value, supports: () => true },
    Element, HTMLElement: Element, SVGElement: Element, AbortController,
    innerWidth: 640, innerHeight: 480, getComputedStyle: (node) => node.style,
    performance: { timeOrigin: 1 },
    setTimeout: () => 1, clearTimeout: () => {},
  };
  const workflow = runInNewContext('(' + pageWorkflow.toString() + ')', context);
  await workflow({ origin, action: 'pick' });
  listeners.get('pointerdown')({ target: button, button: 0, isTrusted: true, clientX: 20, clientY: 20, preventDefault() {}, stopImmediatePropagation() {} });
  listeners.get('pointerup')({ target: button, isTrusted: true, clientX: 68, clientY: 54, preventDefault() {}, stopImmediatePropagation() {} });
  const target = await workflow({ origin, action: 'target' });
  assert.equal(target.selector, '[data-testid="save"]');
  assert.equal(target.style.color, 'blue');
  assert.equal(JSON.stringify(target.rect), '[20,20,48,34]');
  window.scrollY = 60;
  assert.match((await workflow({ origin, action: 'target' })).error, /Pick the region again/);
  window.scrollY = 0;
  await workflow({ origin, action: 'style', property: 'color', value: 'red' });
  assert.equal(button.style.getPropertyValue('color'), 'red');
  assert.match((await workflow({ origin, action: 'style', property: 'color', value: 'url(test)' })).error, /Unsupported/);
  await workflow({ origin, action: 'undo' });
  assert.equal(button.style.getPropertyPriority('color'), 'important');
  assert.equal(button.style.getPropertyValue('color'), 'blue');

  await workflow({ origin, action: 'record' });
  listeners.get('click')({ target: button, isTrusted: true });
  const story = validateStory({ ...await workflow({ origin, action: 'stop' }), expect: 'Saved' });
  assert.match(playwrightDraft(story), /page\.locator\(.*save/);
  assert.doesNotMatch(JSON.stringify(story), /not a recorded value/);
  assert.match((await workflow({ origin: 'http://localhost:4000', action: 'target' })).error, /origin changed/);
  assert.throws(() => localUrl('https://example.test/app'));
  assert.throws(() => validateStory({ ...story, pathname: '//example.test/app' }));
});

test('local evidence supports only named keyboard input and an explicit focus check', () => {
  const story = validateStory({ pathname:'/settings', selectors:['#panel'], keyboard:['Escape'],
    expectedFocus:'#panel-trigger', expect:'Panel closed' });
  const draft = playwrightDraft(story);
  assert.match(draft, /keyboard\.press\("Escape"\)/);
  assert.match(draft, /toBeFocused/);
  assert.throws(() => validateStory({ ...story, keyboard:['password'] }));
  assert.throws(() => validateStory({ ...story, keyboard:Array(30).fill('Tab') }));
  assert.throws(() => validateStory({ ...story, expectedFocus:'a\nb' }));
  assert.throws(() => validateStory({ ...story, pathname:['/settings'] }));
});

test('a prior pick cannot cancel a replacement picker through deferred cleanup', async () => {
  class TestElement {
    style = { cursor: 'initial' };
  }
  const documentElement = new TestElement();
  const listeners = new Map();
  const timers = new Map();
  let nextTimer = 0;
  const origin = 'http://localhost:3000';
  const window = { addEventListener(name, listener, { signal }) {
    listeners.set(name, listener);
    signal.addEventListener('abort', () => {
      if (listeners.get(name) === listener) listeners.delete(name);
    }, { once: true });
  } };
  const workflow = runInNewContext('(' + pageWorkflow.toString() + ')', {
    window, location: { origin }, document: { documentElement },
    Element: TestElement, AbortController, innerWidth: 640, innerHeight: 480,
    setTimeout(fn, delay) {
      const handle = ++nextTimer;
      timers.set(handle, { fn, delay });
      return handle;
    },
    clearTimeout(handle) { timers.delete(handle); },
  });
  await workflow({ origin, action: 'pick' });
  const event = {
    target: documentElement, button: 0, isTrusted: true, clientX: 20, clientY: 20,
    preventDefault() {}, stopImmediatePropagation() {},
  };
  listeners.get('pointerdown')(event);
  listeners.get('pointerup')(event);
  const deferred = [...timers.values()].find(({ delay }) => delay === 100);
  assert.ok(deferred);

  await workflow({ origin, action: 'pick' });
  const replacement = listeners.get('pointerdown');
  assert.ok(replacement);
  assert.deepEqual([...timers.values()].map(({ delay }) => delay), [30_000]);
  deferred.fn(); // Simulate a callback that was queued just before cancellation.
  assert.equal(listeners.get('pointerdown'), replacement);
  assert.equal(documentElement.style.cursor, 'crosshair');
  listeners.get('keydown')({ key: 'Escape' });
  assert.equal(documentElement.style.cursor, 'initial');
  assert.equal(listeners.has('pointerdown'), false);
});

test('annotation crop refuses geometry changes before or during capture', async () => {
  for (const changeAt of [2, 3]) {
    let targetCalls = 0;
    let screenshots = 0;
    const warnings = [];
    const ctx = { mode: 'tui', hasUI: true, ui: {
      input: async () => 'Adjust the gap',
      notify: (text) => warnings.push(text),
      editor: async () => assert.fail('No draft should include a stale crop'),
    } };
    const reply = (text, details = {}) => ({ content: [{ type: 'text', text }], details });
    const call = async (_id, { tool }) => {
      if (tool === '__target__') return reply('http://localhost:3000');
      if (tool === '__workflow__') {
        ++targetCalls;
        return reply(JSON.stringify({
          selector: '#button', rect: [targetCalls >= changeAt ? 12 : 10, 10, 40, 40],
          viewport: [640, 480], pickRevision: 1, documentEpoch: 1,
        }));
      }
      assert.equal(tool, 'take_screenshot');
      screenshots++;
      return reply('', { images: ['/not-needed.png'] });
    };
    await browserWorkflow('note 1 crop', ctx, call);
    assert.equal(screenshots, changeAt - 2);
    assert.deepEqual(warnings, ['The crop target moved or changed. Pick the region again.']);
  }
});

test('browser annotation is read-only and only Enter places it in the composer', async () => {
  const drafts = [];
  for (const key of ['\u001b', '\r']) {
    const ctx = { mode: 'tui', hasUI: true, ui: {
      input: async () => 'Tighten gap',
      notify: (text) => assert.fail(text),
      editor: () => assert.fail('annotation preview is read-only'),
      setEditorText: (text) => drafts.push(text),
      custom: async (factory) => new Promise((resolve) => {
        const viewer = factory({ terminal: { rows: 24 }, requestRender() {} }, { fg: (_color, value) => value }, {}, resolve);
        const before = viewer.render(120);
        viewer.handleInput('y');
        assert.deepEqual(viewer.render(120), before, 'typing does not change the preview');
        assert.match(before.join('\n'), /Tighten gap/);
        viewer.handleInput(key);
      }),
    } };
    const reply = (text) => ({ content: [{ type: 'text', text }], details: {} });
    await browserWorkflow('note 1', ctx, async (_id, { tool }) =>
      reply(tool === '__target__' ? 'http://localhost:3000' : '{"selector":"#hero"}'));
    assert.equal(drafts.length, key === '\r' ? 1 : 0);
  }
  assert.match(drafts[0], /Tighten gap$/);
});

test('malformed browser commands show usage without dispatching any bridge operation', async () => {
  const variants = [
    ['pick 1 extra', 'pick ID'],
    ['note 1 crpo', 'note ID [text | crop]'],
    ['note 1 crop extra', 'note ID [text | crop]'],
    ['record 1 stpo', 'record ID [stop]'],
    ['record 1 stop extra', 'record ID [stop]'],
    ['undo-style 1 extra', 'undo-style ID'],
    ['style 1 color', 'style ID PROPERTY VALUE'],
  ];
  for (const [command, syntax] of variants) {
    const warnings = [];
    const calls = [];
    const ctx = { mode: 'tui', hasUI: true, ui: {
      notify: (text, level) => warnings.push([text, level]),
      input: async () => assert.fail('Invalid commands must not open a prompt'),
    } };
    const handled = await browserWorkflow(command, ctx, async (_id, { tool }) => {
      calls.push(tool);
      throw new Error('Unexpected bridge dispatch');
    });
    assert.equal(handled, true);
    assert.deepEqual(calls, [], command);
    assert.deepEqual(warnings, [[`Usage: /browser ${syntax}`, 'error']], command);
  }
});

test('record stop accepts the documented action instead of starting a replacement', async () => {
  const calls = [];
  const ctx = { mode: 'tui', hasUI: true, ui: {
    notify: (text) => assert.fail(text),
    input: async () => undefined, // Operator cancels before saving a draft.
  } };
  const reply = (text) => ({ content: [{ type: 'text', text }], details: {} });
  assert.equal(await browserWorkflow('record 1 stop', ctx, async (_id, { tool, args }) => {
    calls.push([tool, args.action]);
    return reply(tool === '__target__' ? 'http://localhost:3000' : '{"selectors":["#submit"],"pathname":"/"}');
  }), true);
  assert.deepEqual(calls, [['__target__', undefined], ['__workflow__', 'stop']]);
});

test('isolated browser runner produces a responsive evidence bundle and changed crops', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pi-browser-cli-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const module = join(dir, 'node_modules/playwright');
  await mkdir(module, { recursive: true });
  await writeFile(join(module, 'package.json'), '{"type":"commonjs","main":"index.js"}');
  await writeFile(join(module, 'index.js'), `
    const { writeFile } = require('node:fs/promises');
    const { join } = require('node:path');
    Object.assign(module.exports, { chromium: { async launch() {
      const { default: sharp } = await import(${JSON.stringify(import.meta.resolve('sharp'))});
      return { async close() {}, async newContext({ viewport, recordVideo }) {
        let current, fontsReady;
        return { async close() {}, async route() {}, async routeWebSocket() {}, async newPage() {
          return {
            on() {}, setDefaultTimeout() {},
            async goto(url) { current = url; return { status: () => 200 }; },
            url: () => current,
            getByText: () => ({ first: () => ({ waitFor: async () => {} }) }),
            locator: () => ({ click: async () => {} }),
            evaluate: async () => 0,
            async waitForFunction() { fontsReady = true; },
            async screenshot({ path }) {
              if (!fontsReady) throw new Error('fonts not checked before capture');
              await sharp({ create: { width: 16, height: 12, channels: 3, background: process.env.PI_BROWSER_TEST_COLOR } }).png().toFile(path);
            },
            video: () => recordVideo && { async path() {
              const file = join(recordVideo.dir, viewport.width + '.webm');
              await writeFile(file, 'test video');
              return file;
            } },
          };
        } };
      } };
    } } });
  `);
  async function evidence(color, args) {
    const { stdout } = await run(process.execPath, [cli, 'evidence', 'http://localhost:3000/settings', '--expect', 'Saved', ...args], {
      cwd: dir, env: { ...process.env, PI_BROWSER_TEST_COLOR: color },
    }).catch((error) => {
      if (error.code !== 1 || !error.stdout) throw error;
      return error;
    });
    return JSON.parse(stdout);
  }
  const baseline = await evidence('white', []);
  t.after(() => rm(baseline.evidence, { recursive: true, force: true }));
  const current = await evidence('black', ['--baseline', baseline.evidence, '--video']);
  t.after(() => rm(current.evidence, { recursive: true, force: true }));
  assert.equal(baseline.passed, true);
  assert.equal(current.passed, false);
  assert.deepEqual(current.results.map((row) => row.diff.changed), [192, 192]);
  assert.match(await readFile(join(current.evidence, 'report.md'), 'utf8'), /changed crop.*video/);
  assert.match(current.preview, /preview\.png$/);
});

test('offline PNG comparison distinguishes exact matches, tolerance, and dimension changes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pi-visual-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const png = (name, width, background) => sharp({ create: { width, height: 12, channels: 3, background } })
    .png().toFile(join(dir, name));
  await Promise.all([
    png('baseline.png', 16, '#000000'),
    png('shifted.png', 16, '#010101'),
    png('smaller.png', 15, '#000000'),
  ]);
  async function compare(name, ...args) {
    try {
      const { stdout } = await run(process.execPath, [cli, 'compare', 'baseline.png', name, ...args], { cwd: dir });
      return [0, JSON.parse(stdout)];
    } catch (error) {
      if (error.code !== 1 || !error.stdout) throw error;
      return [1, JSON.parse(error.stdout)];
    }
  }
  const [code, exact] = await compare('shifted.png');
  assert.equal(code, 1);
  assert.deepEqual(exact, {
    passed: false, changed: 192, pixels: 192, maxChannelDelta: 1, pixelDelta: 0,
    rect: { left: 0, top: 0, width: 16, height: 12 },
  });
  assert.equal((await compare('baseline.png'))[0], 0);
  assert.equal((await compare('shifted.png', '--pixel-delta', '1'))[0], 0);
  assert.deepEqual(await compare('smaller.png', '--pixel-delta', '255'), [
    1, { passed: false, dimensionsChanged: true, expected: [16, 12], actual: [15, 12] },
  ]);
  await assert.rejects(compare('shifted.png', '--pixel-delta', '256'),
    (error) => error.code === 2 && error.stderr.includes('whole number'));
  assert.deepEqual((await readdir(dir)).sort(), ['baseline.png', 'shifted.png', 'smaller.png']);
});
