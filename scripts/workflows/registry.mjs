import { auditOptions } from './audit-options.mjs';
import { validPatch } from './review/patch-input.mjs';

const arity = new Map([['summary', [1, 2]], ['detail', [3, 4]], ['verify', [1]]]);

// Trusted, versioned recipes. Mode and arguments never choose an executable.
export const workflowRegistry = new Map(Object.entries({
  context: {
    usage: 'context', purpose: 'Inventory Pi instruction files; never read their contents into the report.',
    access: 'read', agent: true,
    plan: (args) => !args.length && ['context-files.mjs'],
  },
  release: {
    usage: 'release summary BASE [HEAD] | detail BASE HEAD GROUP [PAGE] | verify VERSION',
    purpose: 'Group committed history or validate a changelog heading; not release writing or publishing.',
    access: 'read', agent: true,
    plan: ([mode, ...args]) => arity.get(mode)?.includes(args.length) && !args.some((s) => s.startsWith('-')) &&
      ['release-prep.mjs', mode, ...args],
  },
  session: {
    usage: 'session current [totals] | previous', purpose: 'Summarize the selected session or its same-project predecessor.',
    access: 'operator: session logs', agent: false,
    plan: (args, interactive) => {
      if (args.length === 2 && args[0] === 'current' && args[1] === 'totals') return ['session-cost.mjs', 'current', '--totals'];
      if ((args.length === 1 && ['current', 'previous'].includes(args[0])) ||
          (!interactive && args.length === 2 && args[0] === '--file')) return ['session-cost.mjs', ...args];
    },
  },
  review: {
    usage: 'review summary | files PAGE | patch staged|unstaged PATH',
    purpose: 'Inventory working-tree changes or preview one literal path; not a full review.',
    access: 'read', agent: true,
    plan: ([mode, arg, path, ...rest]) => {
      if (mode === 'patch' && !rest.length && validPatch(arg, path)) {
        return ['workflows/review/patch.mjs', arg, path];
      }
      if (path === undefined && ((mode === 'summary' && arg === undefined) ||
          (mode === 'files' && /^[1-9]\d{0,5}$/.test(arg ?? '')))) {
        return ['workflows/review/inventory.mjs', arg ?? 'summary'];
      }
    },
  },
  audit: {
    usage: 'audit usage|candidates [DAYS:1–14] [--sessions PATH | --cohort imported|unlisted] [--end UTC] | audit edit-recovery [DAYS:1–14] [--end UTC]', purpose: 'Show local usage, workflow candidates or edit recovery from aggregate counts only.',
    access: 'operator: local log aggregates', agent: false,
    plan: (args, interactive) => (!interactive || !args.includes('--sessions')) && auditOptions(args) &&
      ['workflows/audit.mjs', ...args],
  },
  watch: {
    usage: 'watch backlog', purpose: 'Count open tasks in the saved harness-watch ledger without scanning sessions.',
    access: 'operator: local task ledger', agent: false,
    plan: (args) => args.length === 1 && args[0] === 'backlog' && ['workflows/watch-backlog.mjs'],
  },
  standup: {
    usage: 'standup collect [WINDOW] [-- REPO ...]',
    purpose: 'Collect local Barikoi commit subjects for standup; does not write or publish a report.',
    access: 'read; explicit standup scope', agent: true,
    plan: ([mode, ...args]) => mode === 'collect' && ['workflows/standup.mjs', ...args],
  },
  check: {
    usage: 'check whitespace | staged-whitespace | staged-portable | staged-preflight | prompts | skill NAME | instruction-links', purpose: 'Check whitespace, staged portability, prompt drift, or a local skill’s structure.',
    access: 'read; private log on whitespace failure', agent: true,
    plan: (args) => {
      if (args.length === 2 && args[0] === 'skill' && args[1].length <= 64 &&
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args[1])) {
        return ['workflows/check/skill.mjs', args[1]];
      }
      if (args.length !== 1) return;
      if (args[0] === 'staged-preflight') return ['workflows/check/staged-preflight.mjs'];
      if (args[0] === 'staged-portable') return ['workflows/check/staged-portable.mjs'];
      if (args[0] === 'instruction-links') return ['agents-lint.mjs', '--check-links'];
      if (args[0] === 'prompts') return ['prompt-audit.mjs'];
      if (args[0] === 'whitespace' || args[0] === 'staged-whitespace') {
        const scope = args[0] === 'staged-whitespace' ? ['--cached'] : ['HEAD'];
        return ['run-check.mjs', '--', 'git', 'diff', '--no-ext-diff', '--no-textconv', '--check', ...scope, '--'];
      }
    },
  },
}));
