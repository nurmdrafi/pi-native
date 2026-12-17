export const MAX_NODES = 25_000;
const STATES = ['disabled', 'readonly', 'required', 'checked', 'selected', 'expanded'];
export const snapshotId = (value) => typeof value === 'string' && /^\d+_\d+$/.test(value) && value.length <= 32;
export const normalizeLabel = (text) => text.replace(/\s+/gu, ' ').trim();

export function* snapshotNodes(root) {
  const stack = [root];
  for (let count = 0; stack.length; count++) {
    if (count >= MAX_NODES) throw new Error('snapshot-tree-budget');
    const node = stack.pop();
    if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
    yield node;
    if (Array.isArray(node.children)) {
      if (node.children.length + stack.length > MAX_NODES) throw new Error('snapshot-tree-budget');
      for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
    }
  }
}

export function snapshotRow(node) {
  const name = typeof node.name === 'string'
    ? normalizeLabel(node.name.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu, ' ')) : '';
  let label = '', bytes = 0;
  for (const character of name) {
    const escaped = JSON.stringify(character).slice(1, -1);
    const size = Buffer.byteLength(escaped);
    if (bytes + size > 60) { label += '…'; break; }
    label += escaped;
    bytes += size;
  }
  const role = typeof node.role === 'string' && /^[A-Za-z][A-Za-z0-9-]{0,39}$/.test(node.role) ? node.role : 'text';
  const states = STATES.filter((state) => node[state] === true);
  return `uid=${node.id} ${role} "${label}"${states.length ? ' [' + states.join(',') + ']' : ''}`;
}
