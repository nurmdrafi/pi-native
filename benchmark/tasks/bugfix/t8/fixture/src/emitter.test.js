import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmitter } from './emitter.js';

test('once is consumed before a nested emit', () => {
  const emitter = createEmitter();
  let calls = 0;
  emitter.once('tick', () => {
    calls++;
    if (calls === 1) emitter.emit('tick');
  });
  emitter.emit('tick');
  emitter.emit('tick');
  assert.equal(calls, 1);
});

test('nested emit can consume a later once listener', () => {
  const emitter = createEmitter();
  const calls = [];
  emitter.on('tick', nested => { if (!nested) emitter.emit('tick', true); });
  emitter.once('tick', nested => calls.push(nested));
  emitter.emit('tick', false);
  assert.deepEqual(calls, [true]);
});

test('unsubscribe preserves the current snapshot', () => {
  const emitter = createEmitter();
  const calls = [];
  let unsubscribe;
  emitter.on('tick', () => unsubscribe());
  unsubscribe = emitter.on('tick', value => calls.push(value));
  emitter.emit('tick', 1);
  emitter.emit('tick', 2);
  assert.deepEqual(calls, [1]);
});
