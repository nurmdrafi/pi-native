#!/usr/bin/env node
// Bundle a harness entry (TSX mounting real project components) with the
// project's own esbuild and node_modules, so React, antd and `@/` imports resolve.
//   node bundle-harness.mjs <entry.tsx> <out.js> [--repo <project root>]
// A `process` banner stands in for libraries that read process.env in the browser.
import { createRequire } from 'node:module';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const entry = process.argv[2] && path.resolve(process.argv[2]);
if (!entry) {
  console.error('usage: bundle-harness.mjs <entry.tsx> <out.js> [--repo <project root>]');
  process.exit(2);
}
const out = path.resolve(process.argv[3] ?? entry.replace(/\.[^.]+$/, '.js'));
const repo = path.resolve(arg('repo', process.cwd()));

const require = createRequire(path.join(repo, 'package.json'));
let build;
try {
  ({ build } = require('esbuild'));
} catch {
  console.error(`esbuild is not installed in ${repo} (it ships with vitest; otherwise install it as a dev dependency)`);
  process.exit(1);
}

const aliasPlugin = {
  name: 'at-alias',
  setup(b) {
    b.onResolve({ filter: /^@\// }, (args) => b
      .resolve(path.join(repo, args.path.slice(2)), { resolveDir: args.resolveDir, kind: args.kind })
      .then((r) => (r.errors.length ? r : { path: r.path })));
  },
};

await build({
  entryPoints: [entry],
  bundle: true,
  format: 'iife',
  outfile: out,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"development"' },
  banner: { js: 'var process = { env: { NODE_ENV: "development" }, platform: "browser", browser: true };' },
  nodePaths: [path.join(repo, 'node_modules')],
  plugins: [aliasPlugin],
  loader: { '.css': 'empty', '.svg': 'dataurl' },
  logLevel: 'warning',
});
console.log('bundled', out);
