import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const script = fileURLToPath(new URL('../../scripts/pi-media-preview.mjs', import.meta.url));
const installer = fileURLToPath(new URL('../../scripts/install-media-preview.sh', import.meta.url));

function run(cwd, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'pi preview '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return cwd;
}

async function image(cwd, name, width, height, color = '#c02040') {
  await sharp({ create: { width, height, channels: 3, background: color } }).toFile(join(cwd, name));
  return name;
}

test('bounds one large image and a four-image sheet; numbers and tiles follow argument order', async (t) => {
  const cwd = await fixture(t);
  const input = await image(cwd, 'téléphone 画面.png', 2400, 2400);
  const colors = ['#c02040', '#203040', '#406020', '#204080'];
  const inputs = [input];
  for (const [i, color] of colors.entries()) {
    if (i > 0) inputs.push(await image(cwd, `tile ${i}.png`, 80, 80, color));
  }
  const original = await readFile(join(cwd, input));
  const single = run(cwd, '-o', 'single aperçu.png', input);
  assert.equal(single.status, 0, single.stderr);
  const one = await sharp(join(cwd, 'single aperçu.png')).metadata();
  assert.equal(one.format, 'png');
  assert.ok(one.width <= 960 && one.height <= 960);

  const output = 'résumé 画像.png';
  const sheet = run(cwd, '-o', output, ...inputs);
  assert.equal(sheet.status, 0, sheet.stderr);
  const { data, info } = await sharp(join(cwd, output)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.ok(info.width <= 960 && info.height <= 960);
  const pixel = (x, y) => data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
  const labels = ['010110010010111', '111001111100111', '111001111001111', '101101111001001'];
  for (const [i, color] of colors.entries()) {
    const x = (i % 2) * (info.width / 2) + 8;
    const y = (i < 2 ? 0 : info.height - 112) + 6;
    let label = '';
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) label += pixel(x + col * 2, y + row * 2)[0] === 0 ? '1' : '0';
    }
    assert.equal(label, labels[i], `label ${i + 1}`);
    assert.deepEqual(pixel(x, y + 18), Buffer.from(color.slice(1), 'hex'));
  }
  assert.deepEqual(await readFile(join(cwd, input)), original);
});

test('refuses to overwrite an existing file', async (t) => {
  const cwd = await fixture(t);
  const input = await image(cwd, 'in.png', 24, 24);
  await writeFile(join(cwd, 'out.png'), 'keep me');
  const result = run(cwd, '-o', 'out.png', input);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /EEXIST/);
  assert.equal(await readFile(join(cwd, 'out.png'), 'utf8'), 'keep me');
});

test('missing arguments and missing input files leave no output', async (t) => {
  const cwd = await fixture(t);
  const input = await image(cwd, 'in.png', 24, 24);
  const noArgs = run(cwd, '-o', 'out.png');
  assert.equal(noArgs.status, 2, noArgs.stderr);
  assert.match(noArgs.stderr, /one to four/);
  const missing = run(cwd, '-o', 'out.png', input, 'not here.png');
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /not here\.png/);
  await assert.rejects(readFile(join(cwd, 'out.png')), { code: 'ENOENT' });
});

test('rejects an input above 24 megapixels without writing a preview', async (t) => {
  const cwd = await fixture(t);
  const input = await image(cwd, 'too-big.png', 6001, 4000);
  const result = run(cwd, '-o', 'out.png', input);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /pixel limit|24 megapixels/i);
  await assert.rejects(readFile(join(cwd, 'out.png')), { code: 'ENOENT' });
});

test('accepts JPEG, WebP, GIF and TIFF inputs', async (t) => {
  const cwd = await fixture(t);
  const inputs = [];
  for (const ext of ['jpg', 'webp', 'gif', 'tiff']) inputs.push(await image(cwd, `in.${ext}`, 24, 24));
  const result = run(cwd, '-o', 'out.png', ...inputs);
  assert.equal(result.status, 0, result.stderr);
  assert.equal((await sharp(join(cwd, 'out.png')).metadata()).format, 'png');
});

test('the existing Unix launcher forwards paths from outside the checkout', { skip: process.platform === 'win32' }, async (t) => {
  const cwd = await fixture(t);
  const input = await image(cwd, 'in space.png', 24, 24);
  const root = join(cwd, 'harness dépôt');
  await mkdir(join(root, 'scripts'), { recursive: true });
  await mkdir(join(root, 'bin'));
  const setup = join(root, 'scripts', 'install-media-preview.sh');
  const launcher = join(root, 'bin', 'pi-media-preview');
  await copyFile(installer, setup);
  await symlink(script, join(root, 'scripts', 'pi-media-preview.mjs'));
  await writeFile(launcher, '#!/usr/bin/env python3\n'); // An older local install.
  const install = spawnSync('sh', [setup], { cwd, encoding: 'utf8' });
  assert.ifError(install.error);
  assert.equal(install.status, 0, install.stderr);

  const result = spawnSync(launcher, ['-o', 'out space.png', input], { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal((await sharp(join(cwd, 'out space.png')).metadata()).format, 'png');
});
