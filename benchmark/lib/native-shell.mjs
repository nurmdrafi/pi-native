import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Match the wrapper's default binary. Preserve the historical bridge variable
// so the Freehand adapter and Pi can run the same executable.
export function nativeShellConfig(benchmarkDir, env = process.env) {
  const path = resolve(benchmarkDir, env.SUPERBASH_BIN || '../bin/superbash');
  const sha256 = existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;
  return { path, sha256, env: { SUPERBASH_BIN: path, PI_BASH_BIN: path, BENCH_PIBASH: path } };
}
