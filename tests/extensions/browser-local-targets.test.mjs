import test from 'node:test';
import assert from 'node:assert/strict';
import { matchingLocalPageIds } from '../../extensions/chrome-devtools-mcp/access.mjs';

const host = 'http://localhost:3000';

test('localhost reuse preserves existing filters unless a different filter is requested', () => {
  const pages = { structured: { pages: [
    { id: 6, url: host + '/dashboard?filter=paid#totals' },
    { id: 7, url: host + '/dashboard?filter=unpaid' },
    { id: 8, url: host + '/settings' },
    { id: 9, url: 'http://localhost:3001/dashboard?filter=paid#totals' },
    { id: 10, url: 'http://localhost.example:3000/dashboard' },
  ] } };
  assert.deepEqual(matchingLocalPageIds(pages, host + '/dashboard'), [6, 7]);
  assert.deepEqual(matchingLocalPageIds(pages, host + '/dashboard?filter=paid#totals'), [6]);
  assert.deepEqual(matchingLocalPageIds(pages, host + '/dashboard?filter=all'), []);
  assert.deepEqual(matchingLocalPageIds(pages, 'http://localhost.example:3000/dashboard'), []);
});

test('legacy listings ignore URLs in titles and skip ambiguous page IDs', () => {
  const reply = { text: [
    '5: Old (' + host + '/dashboard)',
    '5: Another (' + host + '/dashboard)',
    '6: Topic (' + host + '/dashboard) (' + host + '/settings) [selected]',
    '- 7: ' + host + '/dashboard?filter=paid (current)',
  ].join('\n') };
  assert.deepEqual(matchingLocalPageIds(reply, host + '/dashboard'), [7]);
});
