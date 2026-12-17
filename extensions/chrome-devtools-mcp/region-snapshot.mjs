import { MAX_NODES, normalizeLabel, snapshotId, snapshotNodes, snapshotRow } from './snapshot-rows.mjs';

const REGIONS = new Set(['form', 'dialog', 'alertdialog', 'region', 'main', 'navigation', 'search', 'complementary', 'group']);
const CONTROLS = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'option', 'slider', 'spinbutton', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'disclosuretriangle', 'heading']);
const LIMIT = 10;
export function parseRegionScope(scope) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) return;
  const { role, name, ...rest } = scope;
  if (Object.keys(rest).length || !REGIONS.has(role) || (name !== undefined &&
      (typeof name !== 'string' || name.length > 120 || !name.trim() || /[\x00-\x1f\x7f]/.test(name)))) return;
  return { role, name: name === undefined ? undefined : normalizeLabel(name).toLowerCase() };
}

export function parseRegion({ role, name, offset = 0, ...rest }) {
  const scope = parseRegionScope({ role, name });
  if (!scope || !Number.isSafeInteger(offset) || offset < 0 || offset > MAX_NODES ||
      Object.keys(rest).some((key) => key !== 'pageId')) return;
  return { ...scope, offset };
}

export function selectRegion(snapshot, scope) {
  if (!snapshot || typeof snapshot.role !== 'string') return { error: 'browser-region-unavailable', remedy: 'use a regular snapshot if structured accessibility data is unavailable' };
  let region;
  for (const node of snapshotNodes(snapshot)) {
    if (node.role !== scope.role || (scope.name !== undefined &&
        (typeof node.name !== 'string' || normalizeLabel(node.name).toLowerCase() !== scope.name))) continue;
    if (region) return { error: 'browser-region-ambiguous', remedy: 'specify a unique accessible name or inspect a regular snapshot' };
    region = node;
  }
  return region ? { region } : { error: 'browser-region-not-found', remedy: 'check the accessible role and region name' };
}

export function summarizeRegion(snapshot, query) {
  try {
    const selected = selectRegion(snapshot, query);
    if (selected.error) return selected;
    const { region } = selected;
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
