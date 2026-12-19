import assert from 'node:assert/strict';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import register from '../../extensions/media-viewer/index.ts';

test('viewer activates on demand and only returns image content', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'media-viewer-test-'));
  let command, tool, active = ['superbash'];
  const ctx = { cwd, ui: { notify() {} } };
  const pi = {
    on() {},
    appendEntry() {},
    registerCommand(name, value) { assert.equal(name, 'media'); command = value; },
    registerTool(value) { tool = value; },
    getActiveTools() { return active; },
    setActiveTools(value) { active = value; },
  };
  try {
    await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toFile(join(cwd, 'image.png'));
    writeFileSync(join(cwd, 'text.txt'), 'plain text');
    register(pi);
    assert.equal(tool, undefined);
    await command.handler('on', ctx);
    assert.deepEqual(active, ['superbash', 'view_image']);
    const image = await tool.execute('test', { path: 'image.png' }, undefined, undefined, ctx);
    assert.equal(image.content[0].type, 'image');
    await assert.rejects(tool.execute('test', { path: 'text.txt' }, undefined, undefined, ctx), /unsupported image/);
    await command.handler('off', ctx);
    assert.deepEqual(active, ['superbash']);
  } finally {
    for (const file of ['image.png', 'text.txt']) unlinkSync(join(cwd, file));
    rmdirSync(cwd);
  }
});
