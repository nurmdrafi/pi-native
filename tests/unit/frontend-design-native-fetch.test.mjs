import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

const doc = readFileSync(new URL('../../skills/frontend-design/references/native-fetch.md', import.meta.url), 'utf8');
const helper = doc.slice(doc.indexOf('const buildUrl'), doc.indexOf('// FormData owns'));
const source = stripTypeScriptTypes(`const BASE_URL = 'https://example.test';\n${helper}\nexport { buildUrl };`);
const { buildUrl } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

test('native fetch example serializes scalar and repeated query parameters', () => {
  assert.equal(buildUrl('/items', { q: 'a b', page: 2 }), 'https://example.test/items?q=a+b&page=2');
  assert.equal(buildUrl('https://other.test/items?k=1', { x: [2, 3] }), 'https://other.test/items?k=1&x=2&x=3');
});

test('native fetch example leaves the URL unchanged without query values', () => {
  assert.equal(buildUrl('/items'), 'https://example.test/items');
  assert.equal(buildUrl('/items', { skip: null }), 'https://example.test/items');
});
