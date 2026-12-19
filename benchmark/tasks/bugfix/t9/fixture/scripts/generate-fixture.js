import { writeFileSync } from 'node:fs';
writeFileSync(new URL('../test/example.json', import.meta.url), '[1,10,100]\n');
