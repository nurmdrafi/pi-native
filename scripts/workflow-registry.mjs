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
    usage: 'session current | previous', purpose: 'Summarize the selected session or its same-project predecessor.',
    access: 'operator: session logs', agent: false,
    plan: (args, interactive) => ((args.length === 1 && ['current', 'previous'].includes(args[0])) ||
      (!interactive && args.length === 2 && args[0] === '--file')) && ['session-cost.mjs', ...args],
  },
  review: {
    usage: 'review summary | files PAGE', purpose: 'Inventory working-tree changes, not a code review or an unpushed range.',
    access: 'read', agent: true,
    plan: ([mode, page, ...rest]) => !rest.length && ((mode === 'summary' && page === undefined) ||
      (mode === 'files' && /^[1-9]\d{0,5}$/.test(page ?? ''))) &&
      ['workflow-evidence.mjs', 'review', page ?? 'summary'],
  },
  audit: {
    usage: 'audit usage | candidates [DAYS:1–14]', purpose: 'Show local usage or shortlist workflow candidates from counts only.',
    access: 'operator: local log aggregates', agent: false,
    plan: ([mode, days = '7', ...rest]) => ['usage', 'candidates'].includes(mode) && !rest.length &&
      /^(?:[1-9]|1[0-4])$/.test(days) && ['workflow-evidence.mjs', mode, days],
  },
  check: {
    usage: 'check whitespace | prompts', purpose: 'Check a patch for whitespace or the bundled prompt rules for drift; not a full test suite.',
    access: 'read; private log on whitespace failure', agent: true,
    plan: (args) => {
      if (args.length !== 1) return;
      if (args[0] === 'prompts') return ['prompt-audit.mjs'];
      if (args[0] === 'whitespace') return ['run-check.mjs', '--', 'git', 'diff', '--no-ext-diff', '--no-textconv', '--check', 'HEAD', '--'];
    },
  },
}));
