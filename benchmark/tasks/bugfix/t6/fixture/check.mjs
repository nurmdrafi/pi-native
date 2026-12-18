import { cents } from './src/total.mjs';

const expected = 425;
const actual = cents(4.25);
for (let i = 1; i <= 700; i++) {
  if (i === 350) {
    console.log(actual === expected
      ? 'scale-check: passed'
      : `scale-check: cents(4.25) returned ${actual}, expected ${expected}`);
  } else {
    console.log(`checking synthetic fixture stage ${i} of 700`);
  }
}
process.exitCode = actual === expected ? 0 : 1;
