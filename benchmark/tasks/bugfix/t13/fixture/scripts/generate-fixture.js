import { readFileSync, writeFileSync } from 'node:fs';
const data = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
writeFileSync(new URL('../test/fixtures/catalog.json', import.meta.url), JSON.stringify(data) + '\n');
