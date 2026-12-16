import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import sharp from 'sharp';
import { localUrl, validateStory } from '../extensions/chrome-devtools-mcp/story.mjs';

const exec = promisify(execFile);
const viewports = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const usage = 'Usage: node scripts/pi-browser.mjs verify <localhost URL> [--expect TEXT] | evidence <localhost URL> [--baseline DIR] [--story FILE] [--video]';

export async function compareImages(baseline, current, output) {
  const read = (path) => sharp(path, { limitInputPixels: 4_000_000 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [a, b] = await Promise.all([read(baseline), read(current)]);
  const { width, height } = b.info;
  if (a.info.width !== width || a.info.height !== height) return { dimensionsChanged: true };
  let left = width, top = height, right = 0, bottom = 0, changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) <= 16 && Math.abs(a.data[i + 1] - b.data[i + 1]) <= 16 &&
      Math.abs(a.data[i + 2] - b.data[i + 2]) <= 16 && Math.abs(a.data[i + 3] - b.data[i + 3]) <= 16) continue;
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
    changed++;
  }
  if (!changed) return { changed: 0 };
  const rect = { left, top, width: right - left + 1, height: bottom - top + 1 };
  await sharp(current).extract(rect).png().toFile(output);
  return { changed, rect, crop: output };
}

async function run(mode, url, values) {
  let story;
  if (values.story) {
    let json = '';
    if (values.story === '-') {
      process.stdin.setEncoding('utf8');
      for await (const chunk of process.stdin) {
        json += chunk;
        if (Buffer.byteLength(json) > 16_000) throw new Error('Recording exceeds 16 KB.');
      }
    } else json = await readFile(values.story, 'utf8');
    if (Buffer.byteLength(json) > 16_000) throw new Error('Recording exceeds 16 KB.');
    story = validateStory(JSON.parse(json));
  }
  if (story) url = localUrl(new URL(story.pathname, url.origin).href);
  const expected = values.expect ?? story?.expect;
  const require = createRequire(join(process.cwd(), 'package.json'));
  let playwright;
  try { playwright = require.resolve('playwright'); }
  catch { throw new Error('Playwright is not installed in this project. Use the project’s existing Playwright setup.'); }
  const { chromium } = await import(pathToFileURL(playwright).href);
  const folder = await mkdtemp(join(tmpdir(), 'pi-browser-evidence-'));
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const viewport of viewports) {
      const name = viewport.width > 700 ? 'desktop' : 'mobile';
      const context = await browser.newContext({
        viewport, deviceScaleFactor: 1, serviceWorkers: 'block',
        ...(values.video ? { recordVideo: { dir: folder, size: viewport } } : {}),
      });
      try {
        await context.route('**/*', async (route) => {
          const target = new URL(route.request().url());
          if (target.origin !== url.origin) return route.abort();
          try {
            const response = await route.fetch({ maxRedirects: 0, timeout: 5_000 });
            try {
              // Use the direct route. A redirect followed by Chromium could
              // escape request interception after the original route handler.
              if (response.status() >= 300 && response.status() < 400 && response.headers().location) {
                await route.fulfill({ status: 400, body: 'Use a direct app route without redirects.' });
              } else await route.fulfill({ response });
            } finally { await response.dispose(); }
          } catch { await route.abort().catch(() => {}); }
        });
        await context.routeWebSocket('**/*', (socket) => {
          const target = new URL(socket.url());
          target.protocol = target.protocol === 'wss:' ? 'https:' : 'http:';
          if (target.origin === url.origin) socket.connectToServer();
          else socket.close();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(3_000);
        const reports = { consoleErrors: 0, httpErrors: 0, failedRequests: 0 };
        page.on('pageerror', () => reports.consoleErrors++);
        page.on('console', (entry) => { if (entry.type() === 'error') reports.consoleErrors++; });
        page.on('response', (response) => { if (response.status() >= 400) reports.httpErrors++; });
        page.on('requestfailed', () => reports.failedRequests++);
        const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 10_000 });
        if (new URL(page.url()).origin !== url.origin) throw new Error('The app redirected outside the selected origin.');
        for (const step of story?.selectors ?? []) {
          await page.locator(step).click();
          if (page.url() !== url.href) throw new Error('Recording replay left its original document.');
        }
        let expectedVisible = null;
        if (expected) {
          expectedVisible = await page.getByText(expected, { exact: true }).first().waitFor({ state: 'visible' }).then(() => true, () => false);
        }
        const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth));
        const result = { name, viewport, status: response?.status(), overflow, expectedVisible, ...reports };
        if (mode === 'evidence') {
          const shot = join(folder, name + '.png');
          await page.screenshot({ path: shot, animations: 'disabled', timeout: 5_000 });
          result.screenshot = shot;
          if (values.baseline) result.diff = await compareImages(join(resolve(values.baseline), name + '.png'), shot, join(folder, name + '-changed.png'));
        }
        const video = page.video();
        await context.close();
        if (video) result.video = await video.path();
        results.push(result);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  const passed = results.every((row) => row.status < 400 && !row.overflow && row.expectedVisible !== false &&
    !row.consoleErrors && !row.httpErrors && !row.failedRequests);
  const summary = { passed, route: url.pathname, results };
  if (mode === 'evidence') {
    const sheet = join(folder, 'preview.png');
    await exec(process.execPath, [fileURLToPath(new URL('./pi-media-preview.mjs', import.meta.url)), '-o', sheet, ...results.map((row) => row.screenshot)]);
    const report = join(folder, 'report.json');
    await writeFile(report, JSON.stringify({ ...summary, preview: sheet }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await writeFile(join(folder, 'report.md'), [
      '# Browser verification', '', 'Route ' + JSON.stringify(url.pathname), '',
      passed ? 'Checks passed.' : 'Checks found issues.', '', '[Desktop and mobile preview](preview.png)', '',
      ...results.map((row) => '- [' + row.name + '](' + row.name + '.png) ' + row.viewport.width + '×' + row.viewport.height +
        ', HTTP ' + row.status + ', ' + row.overflow + ' px overflow, ' + row.consoleErrors + ' console errors, ' +
        row.httpErrors + ' HTTP errors, ' + row.failedRequests + ' failed requests' +
        (row.expectedVisible === null ? '' : ', expected state ' + (row.expectedVisible ? 'visible' : 'missing')) +
        (row.diff?.changed ? ' · [changed crop](' + row.name + '-changed.png)' : '') +
        (row.video ? ' · [video](' + encodeURIComponent(row.video.split('/').at(-1)) + ')' : '')),
      '',
    ].join('\n'), { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ ...summary, evidence: folder, preview: sheet }));
  } else console.log(JSON.stringify(summary));
  if (!passed) process.exitCode = 1;
}

if (import.meta.main) {
  try {
    const [mode, ...args] = process.argv.slice(2);
    if (mode === '--help' || mode === undefined) console.log(usage);
    else {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
        expect: { type: 'string' }, baseline: { type: 'string' }, story: { type: 'string' }, video: { type: 'boolean' },
      } });
      if (!['verify', 'evidence'].includes(mode) || positionals.length !== 1 || (mode === 'verify' && (values.video || values.baseline))) throw new Error(usage);
      await run(mode, localUrl(positionals[0]), values);
    }
  } catch (error) {
    console.error('pi-browser: ' + String(error?.message ?? error).split('\n')[0].slice(0, 300));
    process.exitCode = 2;
  }
}
