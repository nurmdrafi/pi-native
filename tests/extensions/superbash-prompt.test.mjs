import assert from 'node:assert/strict';
import test from 'node:test';
import { basename, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { getDocsPath, getExamplesPath, getReadmePath } from '@earendil-works/pi-coding-agent';
import register from '../../extensions/superbash/index.ts';

let beforeAgentStart, shellTool;
register({ registerTool(tool) { shellTool = tool; }, on(name, handler) {
  if (name === 'before_agent_start') beforeAgentStart = handler;
} });

function options(overrides = {}) {
  return { selectedTools: ['superbash'], sections: {}, ...overrides };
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

test('does not replace custom prompts, existing docs, or prompts without superbash', () => {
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
  assert.doesNotMatch(rules, /PI_\*/);
  assert.match(rules, /omit timeout, waitMs and action/);
  assert.match(rules, /background use waitMs/);
  assert.match(rules, /Await status: waitMs=10000-30000/);
  assert.equal(shellTool.promptSnippet, 'Run shell commands with bounded output');
  for (const hint of ['Check effects before retrying', 'Do not rerun to recover it',
    'session cwd', 'toolchains and cd in the same call', 'timeout (seconds), not GNU timeout',
    'npx for missing CLIs', 'newline before >>', 'Paths: fd', 'scoped rg -l', 'rg -nH -o',
    '-F for literals', '-m only to sample per file', 'git diff --stat', 'git diff -- <path>', '--cached',
    'quoted heredocs', 'replace exact text', 'checking its match count', 'Avoid temporary files']) {
    assert.ok(rules.includes(hint), hint);
  }
});

test('coding workflow guidance keeps relevant tests with the edit', () => {
  const rules = shellTool.promptGuidelines.join('\n');
  assert.match(rules, /Batch known independent reads ≤2KB; sequence dependencies/);
  assert.match(rules, /Read source\/tests together; verify with tests/);
});

test('session report guidance enters context only on relevant requests', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const check = prompt => {
    const rules = [...shellTool.promptGuidelines];
    const o = options({ toolGuidelines: { superbash: rules } });
    beforeAgentStart({ messageType: 'user', prompt, systemPromptOptions: o });
    return rules.join('\n');
  };
  assert.doesNotMatch(check('Fix the parser'), /pidx --report/);
  for (const overrides of [{ customPrompt: 'custom' }, { forceSystemPrompt: 'forced' }]) {
    const rules = [...shellTool.promptGuidelines];
    beforeAgentStart({ messageType: 'user', prompt: 'Review session cost',
      systemPromptOptions: options({ ...overrides, toolGuidelines: { superbash: rules } }) });
    assert.doesNotMatch(rules.join('\n'), /pidx --report/);
  }
  const rules = check('Show usage in the previous session');
  assert.equal(rules.includes('pidx --report usage'), existsSync(resolve(root, 'bin/pidx')));
  if (rules.includes('pidx --report usage')) assert.match(rules, /pidx --report lifecycle/);
  const custom = type => {
    const rules = [...shellTool.promptGuidelines];
    beforeAgentStart({ messageType: 'custom', message: { customType: type, content: 'Review session cost' },
      systemPromptOptions: options({ toolGuidelines: { superbash: rules } }) });
    return rules.join('\n');
  };
  assert.doesNotMatch(custom('unrelated'), /pidx --report/);
  assert.equal(custom('freehand-goal-continuation').includes('pidx --report audit'), existsSync(resolve(root, 'bin/pidx')));
});
