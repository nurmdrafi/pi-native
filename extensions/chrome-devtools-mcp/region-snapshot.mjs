const REGIONS = new Set(['form', 'dialog', 'alertdialog', 'region', 'main', 'navigation', 'search', 'complementary', 'group']);
const CONTROLS = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'option', 'slider', 'spinbutton', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'disclosuretriangle', 'heading']);
const LIMIT = 10;
const MAX_NODES = 25_000;
const normalize = (text) => text.replace(/\s+/gu, ' ').trim();
const displayName = (text) => normalize(text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu, ' '));

export function parseRegion({ role, name, offset = 0, ...rest }) {
  if (!REGIONS.has(role) || (name !== undefined && (typeof name !== 'string' || name.length > 120 ||
      !name.trim() || /[\x00-\x1f\x7f]/.test(name))) ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > MAX_NODES ||
      Object.keys(rest).some((key) => key !== 'pageId')) return;
  return { role, name: name === undefined ? undefined : normalize(name).toLowerCase(), offset };
}

function* nodes(root) {
  const stack = [root];
  for (let count = 0; stack.length; count++) {
    if (count >= MAX_NODES) throw new Error('region-tree-budget');
    const node = stack.pop();
    if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
    yield node;
    if (Array.isArray(node.children)) {
      if (node.children.length + stack.length > MAX_NODES) throw new Error('region-tree-budget');
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
    }
  }
}

function row(node) {
  const name = typeof node.name === 'string' ? displayName(node.name) : '';
  const quoted = JSON.stringify(name);
  const bytes = Buffer.from(quoted);
  const label = bytes.length <= 64
    ? quoted
    : new TextDecoder().decode(bytes.subarray(0, 60), { stream: true }) + '…"';
  const states = ['disabled', 'readonly', 'required', 'checked', 'selected', 'expanded']
    .filter((state) => node[state] === true);
  return `uid=${node.id} ${node.role} ${label}${states.length ? ' [' + states.join(',') + ']' : ''}`;
}

export function summarizeRegion(snapshot, query) {
  if (!snapshot || typeof snapshot.role !== 'string') return { error: 'browser-region-unavailable', remedy: 'use __find__ or take_snapshot' };
  let region;
  try {
    for (const node of nodes(snapshot)) {
      if (node.role !== query.role || (query.name !== undefined &&
          (typeof node.name !== 'string' || normalize(node.name).toLowerCase() !== query.name))) continue;
      if (region) return { error: 'browser-region-ambiguous', remedy: 'specify a unique accessible name or use __find__' };
      region = node;
    }
    if (!region) return { error: 'browser-region-not-found', remedy: 'check the accessible role and region name' };
    let total = 0;
    const rows = [];
    for (const node of nodes(region)) {
      if (node === region || !CONTROLS.has(node.role) || typeof node.id !== 'string' || !/^[0-9]+_[0-9]+$/.test(node.id) || node.id.length > 32) continue;
      if (total++ >= query.offset && rows.length < LIMIT) rows.push(row(node));
    }
    const next = query.offset + rows.length;
    return { text: [
      `Region ${query.role}: ${rows.length} of ${total} controls/headings at offset ${query.offset}. UIDs are from this snapshot.`,
      ...rows,
      ...(next < total ? [`More: set offset to ${next}.`] : []),
    ].join('\n') };
  } catch (error) {
    if (error.message !== 'region-tree-budget') throw error;
    return { error: 'browser-region-tree-too-large', remedy: 'use __find__ with the intended control label' };
  }
}
