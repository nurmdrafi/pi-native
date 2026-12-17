import { MAX_NODES, normalizeLabel, snapshotId, snapshotNodes, snapshotRow } from './snapshot-rows.mjs';

const REGIONS = new Set(['form', 'dialog', 'alertdialog', 'region', 'main', 'navigation', 'search', 'complementary', 'group']);
const CONTROLS = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'option', 'slider', 'spinbutton', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'disclosuretriangle', 'heading']);
const LIMIT = 10;
export function parseRegion({ role, name, offset = 0, ...rest }) {
  if (!REGIONS.has(role) || (name !== undefined && (typeof name !== 'string' || name.length > 120 ||
      !name.trim() || /[\x00-\x1f\x7f]/.test(name))) ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > MAX_NODES ||
      Object.keys(rest).some((key) => key !== 'pageId')) return;
  return { role, name: name === undefined ? undefined : normalizeLabel(name).toLowerCase(), offset };
}

export function summarizeRegion(snapshot, query) {
  if (!snapshot || typeof snapshot.role !== 'string') return { error: 'browser-region-unavailable', remedy: 'use __find__ or take_snapshot' };
  let region;
  try {
    for (const node of snapshotNodes(snapshot)) {
      if (node.role !== query.role || (query.name !== undefined &&
          (typeof node.name !== 'string' || normalizeLabel(node.name).toLowerCase() !== query.name))) continue;
      if (region) return { error: 'browser-region-ambiguous', remedy: 'specify a unique accessible name or use __find__' };
      region = node;
    }
    if (!region) return { error: 'browser-region-not-found', remedy: 'check the accessible role and region name' };
    let total = 0;
    const rows = [];
    for (const node of snapshotNodes(region)) {
      if (node === region || !CONTROLS.has(node.role) || !snapshotId(node.id)) continue;
      if (total++ >= query.offset && rows.length < LIMIT) rows.push(snapshotRow(node));
    }
    const next = query.offset + rows.length;
    return { text: [
      `Region ${query.role}: ${rows.length} of ${total} controls/headings at offset ${query.offset}. UIDs are from this snapshot.`,
      ...rows,
      ...(next < total ? [`More: set offset to ${next}.`] : []),
    ].join('\n') };
  } catch (error) {
    if (error.message !== 'snapshot-tree-budget') throw error;
    return { error: 'browser-region-tree-too-large', remedy: 'inspect a needed section from the regular snapshot spill' };
  }
}
