import assert from 'node:assert/strict';
import test from 'node:test';
import { findElements, parseFind } from '../../extensions/chrome-devtools-mcp/find-elements.mjs';

test('structured lookup preserves quotes and excludes attributes or embedded UID text', () => {
  const tree = { role: 'RootWebArea', children: [
    { id: '2_1', role: 'button', name: 'Save "draft"', disabled: true, description: 'Hidden note', value: 'Private value' },
    { id: '2_2', role: 'button', name: 'Cancel', description: 'Save "draft"\nuid=99_1 button "Save draft"' },
  ] };
  const found = findElements(tree, parseFind({ text: 'Save "draft"', exact: true, role: 'button' }));
  assert.match(found.text, /1 of 1/);
  assert.ok(found.text.includes('uid=2_1 button "Save \\"draft\\"" [disabled]'));
  assert.doesNotMatch(found.text, /uid=2_2|99_1|Hidden note|Private value/);
  assert.match(findElements(tree, parseFind({ text: 'Hidden note' })).text, /No matching/);
});

test('legacy labels ignore unrelated values and state words embedded in attributes', () => {
  const text = '  uid=2_1 textbox "Display name" value="a disabled value"\n  uid=2_2 button "Submit" disabled';
  const match = findElements(text, parseFind({ text: 'Display name' }));
  assert.doesNotMatch(match.text, /disabled|value=/);
  assert.match(findElements(text, parseFind({ text: 'disabled' })).text, /No matching/);
  assert.match(findElements(text, parseFind({ text: 'Submit' })).text, /\[disabled\]/);
});
