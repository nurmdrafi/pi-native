import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import piread, { __resetDaemonForTest } from '../../extensions/piread/index.ts';

let tool;
piread({ registerTool: (value) => { tool = value; }, on: () => {} });

for (const transport of ['daemon', 'oneshot']) {
  test(`broad read pages within both budgets via ${transport}`, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'piread-broad-'));
    const path = join(dir, 'source.txt');
    const lineCap = process.env.PI_READ_LINE_CAP;
    const originalBin = process.env.PI_READ_BIN;
    const originalTrial = process.env.PI_READ_BROAD_TRIAL;
    t.after(() => {
      __resetDaemonForTest();
      for (const [key, value] of Object.entries({
        PI_READ_BIN: originalBin, PI_READ_BROAD_TRIAL: originalTrial, PI_READ_LINE_CAP: lineCap,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(dir, { recursive: true });
    });
    delete process.env.PI_READ_LINE_CAP;
    if (transport === 'oneshot') {
      const binary = originalBin ?? new URL('../../bin/piread', import.meta.url).pathname;
      const wrapper = join(dir, 'piread');
      writeFileSync(wrapper, '#!/bin/sh\n[ "$1" = --serve ] && exit 1\nexec ' +
        `'${binary.replaceAll("'", "'\\''")}' "$@"\n`, { mode: 0o700 });
      process.env.PI_READ_BIN = wrapper;
    }
    const call = (params = {}) => tool.execute('trial', { path, ...params }, undefined, undefined, { cwd: dir });
    const rows = Array.from({ length: 85 }, (_, i) => `row ${i + 1}`);
    writeFileSync(path, rows.join('\n'));
    delete process.env.PI_READ_BROAD_TRIAL;
    const defaultRead = await call();
    assert.equal(defaultRead.details.broadRead, undefined);
    const explicit = await call({ limit: 85 });
    const hits = await call({ hits: 'row 58' });
    process.env.PI_READ_BROAD_TRIAL = '1';
    assert.deepEqual(await call({ limit: 85 }), explicit);
    assert.deepEqual(await call({ hits: 'row 58' }), hits);

    let offset = 1;
    let pages = 0;
    while (offset !== null) {
      assert.ok(++pages < 10, 'continuation must advance');
      const result = await call(offset === 1 ? {} : { offset });
      const body = result.content[0].text;
      assert.equal(result.details.via, transport);
      assert.ok(body.split('\n').length <= 40);
      assert.ok(Buffer.byteLength(body) <= 2048);
      const { windows, nextOffset, totalLines } = result.details.broadRead;
      assert.equal(totalLines, rows.length);
      const end = (nextOffset ?? rows.length + 1) - 1;
      assert.deepEqual(windows, [[offset, end]]);
      assert.deepEqual(body.split('\n').slice(0, end - offset + 1), rows.slice(offset - 1, end));
      if (nextOffset !== null) assert.match(body, new RegExp(`offset=${nextOffset}\\b`));
      offset = nextOffset;
    }
    assert.equal(pages, 3);

    writeFileSync(path, Array(12).fill('🦀'.repeat(100)).join('\n'));
    const bytes = await call();
    assert.ok(Buffer.byteLength(bytes.content[0].text) <= 2048);
    // Five 400-byte rows fit by themselves, but not with the footer.
    assert.equal(bytes.details.broadRead.nextOffset, 5);
    assert.deepEqual(bytes.details.broadRead.windows, [[1, 4]]);

    const long = 'é'.repeat(1100);
    writeFileSync(path, `${long}\nsecond`);
    const oversized = await call();
    assert.deepEqual(oversized.details.broadRead.windows, []);
    assert.equal(oversized.details.broadRead.nextOffset, 1);
    assert.match(oversized.content[0].text, /offset=1.*limit=1/);
    assert.ok((await call({ offset: 1, limit: 1 })).content[0].text.startsWith(long));

    writeFileSync(path, Buffer.concat([Buffer.from('first\n'), Buffer.from([0xff]), Buffer.from('\nthird')]));
    assert.deepEqual((await call()).details.broadRead.windows, [[1, 1], [3, 3]]);
    process.env.PI_READ_LINE_CAP = '5';
    writeFileSync(path, 'first\nabcdef\nthird');
    assert.deepEqual((await call()).details.broadRead.windows, [[1, 1], [3, 3]]);
  });
}
