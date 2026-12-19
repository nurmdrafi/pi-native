import assert from 'node:assert/strict';
import test from 'node:test';
import { repeatedToolBlocks } from '../../benchmark/lib/repeated-tool-blocks.mjs';

test('equal matches retain the first source and offset', () => {
  const text = 'a\nb\nc\nd\nstop';
  const previous = ['z\na\nb\nc\nd\nother', 'a\nb\nc\nd\nother'];
  assert.deepEqual(repeatedToolBlocks(text, previous, { minLines: 4, minBytes: 1 }),
    [{ start: 0, count: 4, bytes: 7, source: 0, offset: 1 }]);
});

test('thresholds count UTF-8 bytes and preserve fractional option behavior', () => {
  const text = '🙂\nα\nβ\nγ';
  assert.deepEqual(repeatedToolBlocks(text, [text], { minLines: 4, minBytes: 13 }),
    [{ start: 0, count: 4, bytes: 13, source: 0, offset: 0 }]);
  assert.deepEqual(repeatedToolBlocks(text, [text], { minLines: 4, minBytes: 14 }), []);
  assert.deepEqual(repeatedToolBlocks('a\nb\nc', ['a\nb\nc'], { minLines: 1.5, minBytes: 0 }),
    [{ start: 0, count: 3, bytes: 5, source: 0, offset: 0 }]);
});

test('matches continue after a selected block without changing inputs', () => {
  const previous = ['a\nb\nseparator\nc\nd'];
  const copy = [...previous];
  assert.deepEqual(repeatedToolBlocks('a\nb\nnew\nc\nd', previous, { minLines: 2, minBytes: 1 }),
    [{ start: 0, count: 2, bytes: 3, source: 0, offset: 0 },
      { start: 3, count: 2, bytes: 3, source: 0, offset: 3 }]);
  assert.deepEqual(previous, copy);
});
