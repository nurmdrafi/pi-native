import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { cents } = await import(pathToFileURL(join(process.argv[2], 'src/total.mjs')));
const cases = [[4.25, 425], [0, 0], [-1.25, -125], [0.126, 13]];
const checks = cases.map(([amount, expected]) => ({
  name: `cents(${amount})`,
  pass: cents(amount) === expected,
}));
console.log(JSON.stringify({ pass: checks.every(check => check.pass), checks }));
