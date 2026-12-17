// Run from an app or disposable npm project with Playwright Chromium installed.
// Optional arg: an older pi-browser.mjs in its own checkout's scripts directory.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const current = fileURLToPath(new URL('../scripts/pi-browser.mjs', import.meta.url));
const older = process.argv[2];
const outputRoot = await mkdtemp(join(tmpdir(), 'pi-browser-ab-'));
let color = '#000000';
const server = createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<link rel="icon" href="data:,"><title>Visual fixture</title>' +
    '<style>body{margin:0;background:white}#marker{position:absolute;left:32px;top:64px;width:20px;height:20px;background:' +
    color + '}</style><h1>Visual fixture</h1><div id="marker"></div>');
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

async function evidence(runner, baseline) {
  const url = 'http://127.0.0.1:' + server.address().port;
  let result;
  try {
    result = await exec(process.execPath,
      [runner, 'evidence', url, '--expect', 'Visual fixture', ...(baseline ? ['--baseline', baseline] : [])],
      { timeout: 90_000, maxBuffer: 16_000, env: { ...process.env, TMPDIR: outputRoot, TEMP: outputRoot, TMP: outputRoot } });
  } catch (error) {
    if (error.code !== 1 || !error.stdout) throw error;
    result = error;
  }
  const report = JSON.parse(result.stdout);
  return {
    report,
    brief: {
      exit: result.code ?? 0,
      passed: report.passed,
      viewports: report.results.map(({ name, viewport, diff }) => ({
        name, viewport, changed: diff?.changed, maxChannelDelta: diff?.maxChannelDelta, bounds: diff?.rect,
      })),
    },
  };
}

try {
  const reference = await evidence(current);
  assert.equal(reference.brief.exit, 0);
  const control = await evidence(current, reference.report.evidence);
  assert.equal(control.brief.exit, 0);
  assert.deepEqual(control.brief.viewports.map((v) => v.changed), [0, 0]);
  color = '#010101';
  const previous = older ? await evidence(older, reference.report.evidence) : undefined;
  const changed = await evidence(current, reference.report.evidence);
  assert.equal(changed.brief.exit, 1);
  assert.deepEqual(changed.brief.viewports.map((v) => [v.changed, v.maxChannelDelta, v.bounds]), [
    [400, 1, { left: 32, top: 64, width: 20, height: 20 }],
    [400, 1, { left: 32, top: 64, width: 20, height: 20 }],
  ]);
  console.log(JSON.stringify({ unchanged: control.brief, previous: previous?.brief, current: changed.brief }, null, 2));
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(outputRoot, { recursive: true, force: true });
}
