import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/pi-media.mjs', import.meta.url));

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'pi media '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

function run(cwd, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

// Two pages with distinguishable text; offsets keep the fixture valid for Poppler.
function pdf() {
  const content = (text) => {
    const stream = `BT /F1 12 Tf 20 50 Td (${text}) Tj ET`;
    return `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  };
  const page = (n) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Resources << /Font << /F1 5 0 R >> >> /Contents ${n} 0 R >>`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>', page(6), page(7), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', content('FIRST PAGE'), content('SECOND PAGE')];
  let data = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = String(data.length).padStart(10, '0');
    data += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${offset} 00000 n \n`;
  });
  return `${data}xref\n0 8\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`;
}

const hasPoppler = spawnSync('pdftotext', ['-v']).status === 0;

test('extracts selected PDF pages to a new file without dumping the document', { skip: !hasPoppler }, async (t) => {
  const cwd = await fixture(t);
  await writeFile(join(cwd, 'guide ü.pdf'), pdf());
  const result = run(cwd, 'pdf-text', 'guide ü.pdf', '--pages', '2', '-o', 'guide ü.txt');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /SECOND PAGE/);
  const output = await readFile(join(cwd, 'guide ü.txt'), 'utf8');
  assert.match(output, /SECOND PAGE/);
  assert.doesNotMatch(output, /FIRST PAGE/);
  assert.notEqual(run(cwd, 'pdf-text', 'guide ü.pdf', '-o', 'guide ü.txt').status, 0);
  assert.equal(await readFile(join(cwd, 'guide ü.txt'), 'utf8'), output);
  assert.notEqual(run(cwd, 'pdf-text', 'guide ü.pdf', '--pages', '4:2', '-o', 'invalid.txt').status, 0);
  await assert.rejects(readFile(join(cwd, 'invalid.txt')), { code: 'ENOENT' });
});

test('batch capture loads the recipe-local browser, blocks HTTP(S), and preserves shot order', async (t) => {
  const cwd = await fixture(t);
  await writeFile(join(cwd, 'prototype ü.html'), '<title>Mock</title>');
  const browser = join(cwd, 'node_modules', 'playwright');
  await mkdir(browser, { recursive: true });
  await writeFile(join(browser, 'index.js'), `exports.chromium = {
    async launch({ channel }) {
      if (channel !== 'chrome') throw Error('unexpected browser channel');
      return { async newContext({ viewport, deviceScaleFactor, serviceWorkers }) {
        const events = [viewport.width, deviceScaleFactor, serviceWorkers];
        return {
          async route(pattern, handler) { if (!pattern.test('https://example.com')) throw Error('missing route'); await handler({ abort() { events.push('blocked'); } }); },
          async newPage() { return {
            async goto(url) { if (!url.startsWith('file:') || !url.includes('prototype%20%C3%BC.html')) throw Error('expected encoded local URL'); },
            async click(selector) { events.push(selector); },
            async screenshot({ fullPage }) { events.push(fullPage); return Buffer.from(events.join(',')); },
          }; },
          async close() {},
        };
      }, async close() {} };
    },
  };`);
  await writeFile(join(cwd, 'recipe.mjs'), `export default {
    channel: 'chrome', source: 'prototype ü.html', shots: [
      { output: 'wide.png', viewport: { width: 1440, height: 960 }, async prepare(page) { await page.click('#selected'); } },
      { output: 'narrow.png', viewport: { width: 430, height: 900 }, screenshot: { fullPage: true } },
    ],
  };`);
  const result = run(cwd, 'capture', join(cwd, 'recipe.mjs'));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /wide\.png[\s\S]*narrow\.png/);
  assert.equal(await readFile(join(cwd, 'wide.png'), 'utf8'), '1440,1,block,blocked,#selected,false');
  assert.equal(await readFile(join(cwd, 'narrow.png'), 'utf8'), '430,1,block,blocked,true');
  const repeat = run(cwd, 'capture', join(cwd, 'recipe.mjs'));
  assert.notEqual(repeat.status, 0);
  assert.match(repeat.stderr, /already exists/);
});
