import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampSeconds, durationSeconds, presetMinutes } from './timing.js';

test('durationSeconds converts whole and fractional minutes', () => {
  assert.deepEqual([0, .5, 1, 5].map(durationSeconds), [0, 30, 60, 300]);
});

test('clampSeconds leaves in-range durations and clamps both bounds', () => {
  assert.deepEqual([-3, 0, 4, 10, 25].map((v) => clampSeconds(v, 10)), [0, 0, 4, 10, 10]);
});

test('unrelated presets remain available', () => {
  assert.equal(presetMinutes('hour'), 60);
  assert.equal(presetMinutes('toString'), null);
});
