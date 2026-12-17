import { normalizeLabel, snapshotId, snapshotNodes, snapshotRow } from './snapshot-rows.mjs';

// Keep known-label lookup small enough to avoid a spill by construction.
const MAX_MATCHES = 8;

export function parseFind({ text, role, exact = false, waitMs = 0 }) {
  const label = typeof text === 'string' ? text.trim() : '';
  if (!label || label.length > 120 || /[\x00-\x1f\x7f]/.test(label)) {
    return { error: 'invalid-browser-lookup', remedy: 'pass literal label text (1–120 characters)' };
  }
  if (role !== undefined && (typeof role !== 'string' || !/^[A-Za-z][A-Za-z0-9-]{0,39}$/.test(role))) {
    return { error: 'invalid-browser-lookup', remedy: 'use a browser role such as button, link, or textbox' };
  }
  if (typeof exact !== 'boolean' || !Number.isSafeInteger(waitMs) || waitMs < 0 || waitMs > 5000) {
    return { error: 'invalid-browser-lookup', remedy: 'exact must be boolean, and waitMs must be an integer from 0 through 5000' };
  }
  return { label, needle: normalizeLabel(label).toLowerCase(), role: role?.toLowerCase(), exact, waitMs };
}

// For older/custom MCPs without structured output, accept only rows with
// an unambiguous quoted name and retain simple boolean state tokens.
function* legacyNodes(snapshot) {
  for (const line of snapshot.split('\n')) {
    const match = /^\s*uid=(\d+_\d+)\s+(?:([A-Za-z][A-Za-z0-9-]*)\s+)?"([^"]*)"(.*)$/.exec(line);
    if (!match) continue;
    const extra = match[4];
    if (!/^(?:\s+[a-z][a-z0-9_-]*(?:="[^"]*")?)*(?: \[selected in the DevTools Elements panel\])?$/.test(extra)) continue;
    const node = { id: match[1], role: match[2] ?? 'StaticText', name: match[3] };
    for (const attr of extra.matchAll(/\s+([a-z][a-z0-9_-]*)(?:="([^"]*)")?/g)) {
      if (attr[2] === undefined && ['disabled', 'readonly', 'required', 'checked', 'selected', 'expanded'].includes(attr[1])) node[attr[1]] = true;
    }
    yield node;
  }
}

export function findElements(snapshot, { needle, role, exact }) {
  const matches = [];
  let count = 0;
  const nodes = typeof snapshot === 'string' ? legacyNodes(snapshot) : snapshotNodes(snapshot);
  try {
    for (const node of nodes) {
      if (!snapshotId(node.id) || typeof node.name !== 'string' || (role && (typeof node.role !== 'string' || node.role.toLowerCase() !== role))) continue;
      const label = normalizeLabel(node.name).toLowerCase();
      if (exact ? label !== needle : !label.includes(needle)) continue;
      if (++count <= MAX_MATCHES) matches.push(snapshotRow(node));
    }
  } catch (error) {
    if (error.message !== 'snapshot-tree-budget') throw error;
    return { error: 'browser-find-tree-too-large', remedy: 'inspect the relevant section from the regular snapshot spill' };
  }
  if (!count) return { text: 'No matching snapshot elements. Check the visible label or inspect the page before retrying.' };
  return { text: [`Matching snapshot elements: ${matches.length} of ${count}. Use a fresh uid from this tab.`, ...matches].join('\n') };
}
