import assert from 'node:assert/strict';
import test from 'node:test';
import { bar } from '../../extensions/session-inspection/bars.ts';

test('context bars handle empty, invalid and overfull measurements', () => {
  assert.equal(bar(0, 0, 4), '░░░░');
  assert.equal(bar(NaN, 10, 4), '░░░░');
  assert.equal(bar(-1, 10, 4), '░░░░');
  assert.equal(bar(20, 10, 4), '████');
  assert.equal(bar(5, 10, 4), '██░░');
});
