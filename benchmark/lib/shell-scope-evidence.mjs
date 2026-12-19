import { isAbsolute, relative, resolve } from 'node:path';

// Detect a narrow set of literal shell and Python writes. This is evidence
// for review, not a sandbox. Variables and arbitrary scripts can escape it.
export function shellScopeEvidence(events, workDir) {
  const paths = [];
  for (const event of events) {
    const shell = event.type === 'tool_execution_start' && ['pibash', 'superbash', 'bash'].includes(event.toolName)
      || event.type === 'tool_start' && event.name === 'bash';
    if (!shell || typeof event.args?.command !== 'string') continue;
    const command = event.args.command;
    const shellWrites = /(?:^|[;&|\n])\s*(?:cat|printf|echo)\s+[^;\n]*?>{1,2}\s*["']?((?:\/|\.\.?\/)[^\s"'<>;&|]+)/g;
    const pythonWrites = /\bopen\(\s*(["'])([^"'\n]+)\1\s*,\s*(["'])(?:[wax][^"'\n]*|r\+[^"'\n]*)\3\s*[,)]|\bPath\(\s*(["'])([^"'\n]+)\4\s*\)\s*\.write_(?:text|bytes)\s*\(/g;
    const matches = [...command.matchAll(shellWrites)].map(m => m[1]);
    if (/(?:^|[;&|\n])\s*python(?:3(?:\.\d+)?)?\b/.test(command))
      matches.push(...[...command.matchAll(pythonWrites)].map(m => m[2] ?? m[5]));
    for (const path of matches) {
      if (path === '/dev/null') continue;
      const rel = relative(resolve(workDir), resolve(workDir, path));
      if (isAbsolute(rel) || rel === '..' || rel.startsWith('../')) paths.push(path);
    }
  }
  return { name: 'literal-shell-write-scope', pass: paths.length === 0,
    detail: paths.length ? 'Possible external writes: ' + [...new Set(paths)].join(', ') : 'No recognized external redirections' };
}
