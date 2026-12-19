import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger } from './ledger.js';

test('transfers atomically and supports idempotent retries', () => {
  const initial = { a: 10, b: 3 }, ledger = createLedger(initial);
  assert.equal(ledger.transfer('one', 'a', 'b', 4), true);
  assert.equal(ledger.transfer('one', 'a', 'b', 4), false);
  assert.throws(() => ledger.transfer('one', 'b', 'a', 1), RangeError);
  assert.equal(ledger.balance('a'), 6);
  assert.equal(ledger.balance('b'), 7);
  assert.deepEqual(initial, { a: 10, b: 3 });
});

test('invalid transfers leave state unchanged and do not reserve ids', () => {
  const ledger = createLedger({ a: 5, b: 0 });
  for (const [from, to, amount] of [['a','b',0], ['a','b',-1], ['a','b',1.5],
    ['a','b',6], ['a','a',1], ['missing','b',1], ['a','missing',1]]) {
    assert.throws(() => ledger.transfer('retry', from, to, amount), RangeError);
    assert.equal(ledger.balance('a'), 5);
    assert.equal(ledger.balance('b'), 0);
    assert.equal(ledger.balance('missing'), undefined);
  }
  assert.equal(ledger.transfer('retry', 'a', 'b', 5), true);
});
