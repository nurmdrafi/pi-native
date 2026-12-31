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

test('a named dialog scopes lookup even when ancestor and sibling dialogs use the same label', () => {
  const tree = { role: 'RootWebArea', children: [
    { role: 'dialog', name: 'Outer', children: [
      { id: '2_1', role: 'button', name: 'Save' },
      { role: 'dialog', name: 'Nested', children: [{ id: '2_2', role: 'button', name: 'Save' }] },
    ] },
    { role: 'dialog', name: 'Sibling', children: [{ id: '2_3', role: 'button', name: 'Save' }] },
  ] };
  const query = { text: 'Save', role: 'button', exact: true };
  const scoped = (name) => findElements(tree, parseFind({ ...query, within: { role: 'dialog', name } }));
  const nested = scoped('Nested');
  assert.match(nested.text, /uid=2_2/);
  assert.doesNotMatch(nested.text, /uid=2_[13]/);
  assert.match(scoped('Outer').text, /2 of 2/);
  assert.equal(scoped(undefined).error, 'browser-region-ambiguous');
  assert.equal(scoped('Absent').error, 'browser-region-not-found');
  const legacy = 'uid=2_1 button "Save"';
  assert.equal(findElements(legacy, parseFind({ ...query, within: { role: 'dialog' } })).error, 'browser-region-unavailable');
  assert.equal(parseFind({ ...query, within: { role: 'dialog' }, waitMs: 500 }).error, 'invalid-browser-lookup-scope');
  assert.equal(parseFind({ ...query, within: { role: 'dialog', offset: 3 } }).error, 'invalid-browser-lookup-scope');
});


test("find rejects unsupported arguments rather than silently ignoring them", () => {
  assert.equal(parseFind({ pageId: 1, text: "Save", selector: "#save" }).error, "invalid-browser-lookup");
  assert.equal(parseFind({ pageId: 1, text: "Save" }).label, "Save");
});
