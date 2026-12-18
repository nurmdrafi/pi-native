/**
 * S2 validator runner (spec §5.2, §10): spawn a task's validate.mjs against a workdir
 * and parse its { pass, checks[] } JSON. A crashing validator (non-zero, no JSON)
 * yields grade FAIL with a synthetic `validator-crash` check.
 */
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function runValidator(taskDir, workDir) {
  const script = join(taskDir, 'validate.mjs');
  const r = spawnSync(process.execPath, [script, workDir], { encoding: 'utf8' });
  let grade = null;
  try {
    const parsed = JSON.parse(r.stdout);
    if (typeof parsed?.pass === 'boolean' && Array.isArray(parsed?.checks)) grade = parsed;
  } catch { /* unparseable → crash path below */ }
  if (!grade) {
    const why = r.status !== null ? `exit ${r.status}` : `signal ${r.signal}`;
    return {
      pass: false,
      checks: [{ name: 'validator-crash', pass: false,
        detail: `validator did not emit {pass, checks} JSON (${why}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}` }],
    };
  }
  return grade;
}

/** Candidate files are compared against the frozen fixture, not Git HEAD.
 * A candidate commit therefore cannot hide edits to reference test files.
 * This is a task-scope check, not a security sandbox.
 */
export function gradeWorkdir(task, workDir) {
  if (!task.allowedChanges) return runValidator(task.dir, workDir);
  const original = readTree(join(task.dir, 'fixture'));
  const candidate = readTree(workDir);
  const allowed = new Set(task.allowedChanges);
  const paths = new Set([...original.keys(), ...candidate.keys()]);
  const modified = Array.from(paths).filter((path) => {
    const a = original.get(path), b = candidate.get(path);
    // An allowed new regular file is a valid feature result. Continue to
    // reject deletions, executable-bit changes and non-regular replacements.
    if (allowed.has(path) && !a && b?.type === 'file') return false;
    // A formerly empty directory can become non-empty without disappearing.
    if (a?.type === 'empty-directory' && b?.type === 'empty-directory') return false;
    if (a?.type === 'empty-directory' && !b) {
      try { if (lstatSync(join(workDir, path)).isDirectory()) return false; } catch { /* missing */ }
    }
    if (!a || !b || a.type !== 'file' || b.type !== 'file' || a.mode !== b.mode) return true;
    return !allowed.has(path) && !a.bytes.equals(b.bytes);
  });
  const check = { name: 'fixture-file-scope', pass: modified.length === 0,
    detail: modified.length ? `Unexpected changes: ${modified.join(', ')}` : 'Only allowed source files changed' };
  if (!check.pass) return { pass: false, checks: [check] };
  const result = runValidator(task.dir, workDir);
  return { pass: result.pass, checks: [check, ...result.checks] };
}

function readTree(root) {
  if (!lstatSync(root).isDirectory()) throw new Error('fixture workdir must be a directory');
  const files = new Map();
  function walk(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (prefix === '' && entry.name === '.git' && entry.isDirectory()) continue;
      const path = prefix + entry.name;
      const absolute = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (readdirSync(absolute).length === 0) files.set(path, { type: 'empty-directory' });
        walk(absolute, path + '/');
      } else if (entry.isFile()) {
        files.set(path, { type: 'file', mode: lstatSync(absolute).mode & 0o111, bytes: readFileSync(absolute) });
      } else files.set(path, { type: 'not-file' });
    }
  }
  walk(root, '');
  return files;
}
