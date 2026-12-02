import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cases, schedule, verify } from './phase1-replay-plan.mjs';

const getCase = (id) => cases.find((scenario) => scenario.id === id);

function changedLines(scenario) {
  const [[name, before]] = Object.entries(scenario.files);
  const after = scenario.expected.files[name].split('\n');
  return before.split('\n').flatMap((line, i) => line === after[i] ? [] : [i + 1]);
}

test('the 24-task schedule runs each scenario in both arm orders', () => {
  assert.equal(cases.length, 6);
  assert.equal(new Set(cases.map(({ id }) => id)).size, 6);
  assert.equal(schedule.length, 24);
  for (let i = 0; i < schedule.length; i += 2) {
    const [first, second] = schedule.slice(i, i + 2);
    assert.equal(first.pair, second.pair);
    assert.equal(first.id, second.id);
    assert.equal(first.trial + second.trial, 1);
  }
  for (const { id } of cases) {
    const runs = schedule.filter((entry) => entry.id === id);
    assert.equal(runs.length, 4);
    assert.equal(new Set(runs.map(({ pair }) => pair)).size, 2);
    assert.notEqual(runs[0].trial, runs[2].trial);
  }
});

test('edit oracles change only the intended, separated anchor lines', () => {
  assert.deepEqual(changedLines(getCase('multi-anchor-edit')), [14, 68, 107]);
  const resume = getCase('resume-edit');
  assert.equal(resume.prompts.length, 2);
  assert.deepEqual(changedLines(resume), [17, 86]);
  assert.deepEqual(verify(resume, { reply: 'RESULT 4', files: resume.files }, 'checkpoint'), []);
  assert.deepEqual(verify(resume, { reply: 'RESULT 4', files: resume.expected.files }, 'checkpoint'), ['workers.conf']);
  assert.deepEqual(verify(resume, { files: resume.files }), ['workers.conf']);
  assert.deepEqual(verify(resume, { files: resume.expected.files }), []);
});

test('read-only oracles reject wrong answers and any fixture mutation', () => {
  const discovery = getCase('discovery');
  assert.deepEqual(verify(discovery, { reply: 'RESULT birch,maple\n', files: discovery.files }), []);
  assert.deepEqual(verify(discovery, { reply: 'RESULT maple,birch', files: { 'extra.txt': '' } }), [
    'reply', 'extra.txt', 'routes.conf',
  ]);
});
