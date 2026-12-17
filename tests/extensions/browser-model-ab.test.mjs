import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmsPreferenceUpdate } from '../../benchmark/browser-model-ab.mjs';

test('model fixture grader accepts compact lookup of the actual confirmation', () => {
  const message = 'Preferences updated';
  assert.ok(confirmsPreferenceUpdate('__find__', message,
    'Matching snapshot elements: 1 of 1.\nuid=2_31 StaticText "Preferences updated"'));
  assert.ok(confirmsPreferenceUpdate('__wait__', message, 'Visible text found.'));
  assert.ok(confirmsPreferenceUpdate('wait_for', message, 'Element matching one of ["Preferences updated"] found.'));
  assert.ok(!confirmsPreferenceUpdate('__wait__', message, 'Visible text not found before timeout.'));
  assert.ok(!confirmsPreferenceUpdate('__find__', message, 'uid=4_2 button "Save" description="Preferences updated"'));
  assert.ok(!confirmsPreferenceUpdate('__find__', message, 'uid=4_2 status "Preferences updated tomorrow"'));
  assert.ok(!confirmsPreferenceUpdate('__wait__', 'Wrong text', 'Visible text found.'));
});
