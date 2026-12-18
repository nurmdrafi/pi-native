import assert from 'node:assert/strict';
import test from 'node:test';
import { getDocsPath, getExamplesPath, getReadmePath } from '@earendil-works/pi-coding-agent';
import register from '../../extensions/pibash/index.ts';

let beforeAgentStart;
register({ registerTool() {}, on(name, handler) {
  if (name === 'before_agent_start') beforeAgentStart = handler;
} });

function options(overrides = {}) {
  return { selectedTools: ['pibash'], sections: {}, ...overrides };
}

test('compact documentation preserves Pi paths and leaves other prompt sections alone', () => {
  const o = options({ sections: { custom: 'keep' } });
  beforeAgentStart({ systemPromptOptions: o });
  assert.equal(o.sections.custom, 'keep');
  for (const path of [getReadmePath(), getDocsPath(), getExamplesPath()]) assert.ok(o.sections.docs.includes(path));
  assert.match(o.sections.docs, /Before implementing harness changes, read relevant docs and examples in full/);
  assert.match(o.sections.docs, /following cross-references/);
});

test('does not replace custom prompts, existing docs, or prompts without pibash', () => {
  for (const o of [
    options({ customPrompt: 'user prompt' }),
    options({ forceSystemPrompt: 'forced prompt' }),
    options({ sections: { docs: 'extension docs' } }),
    options({ selectedTools: ['bash'] }),
  ]) {
    const before = structuredClone(o);
    beforeAgentStart({ systemPromptOptions: o });
    assert.deepEqual(o, before);
  }
});
