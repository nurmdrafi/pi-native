import assert from 'node:assert/strict';
import test from 'node:test';
import { basename, dirname } from 'node:path';
import { getDocsPath, getExamplesPath, getReadmePath } from '@earendil-works/pi-coding-agent';
import register from '../../extensions/pibash/index.ts';

let beforeAgentStart, shellTool;
register({ registerTool(tool) { shellTool = tool; }, on(name, handler) {
  if (name === 'before_agent_start') beforeAgentStart = handler;
} });

function options(overrides = {}) {
  return { selectedTools: ['pibash'], sections: {}, ...overrides };
}

test('compact documentation preserves Pi paths and leaves other prompt sections alone', () => {
  const o = options({ sections: { custom: 'keep' } });
  beforeAgentStart({ systemPromptOptions: o });
  assert.equal(o.sections.custom, 'keep');
  const paths = [getReadmePath(), getDocsPath(), getExamplesPath()];
  const root = dirname(paths[0]);
  if (paths.every((path) => dirname(path) === root)) {
    assert.ok(o.sections.docs.includes(`${root} (${paths.map((path) => basename(path)).join(', ')})`));
    assert.equal(o.sections.docs.split(root).length, 2);
  } else {
    for (const path of paths) assert.ok(o.sections.docs.includes(path));
  }
  assert.match(o.sections.docs, /Before changing the harness, read relevant docs and examples in full/);
  assert.match(o.sections.docs, /follow cross-references/);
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


test('compact shell guidance retains recovery, setup, search and patch review hints', () => {
  assert.match(shellTool.description, /stdout\/stderr preview: 40 lines \/ 2 KB/);
  assert.match(shellTool.description, /Full output saved when possible\. No auto-replay/);
  const rules = shellTool.promptGuidelines.join('\n');
  for (const hint of ['Check effects before retrying', 'do not rerun to recover it',
    'session cwd', 'toolchains and cd in the same call', 'timeout (seconds), not GNU timeout',
    'npx for missing CLIs', 'newline before >>', 'Paths: fd', 'scoped rg -l', 'rg -nH -o',
    '-F for literals', '-m only to sample per file', 'git diff --stat', 'git diff -- <path>', '--cached']) {
    assert.ok(rules.includes(hint), hint);
  }
});
