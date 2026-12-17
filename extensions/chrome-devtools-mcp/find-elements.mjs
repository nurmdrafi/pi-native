// Keep known-label lookup small enough to avoid a spill by construction.
const MAX_MATCHES = 8;
const MAX_LINE_BYTES = 160;
const decoder = new TextDecoder('utf-8');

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
  return { label, needle: label.toLowerCase(), role: role?.toLowerCase(), exact, waitMs };
}

// Chrome prints a quoted accessible name followed by attribute tokens.
// Require the entire name instead of matching a prefix or a quoted value.
function matchExactName(content, needle) {
  const quoted = '"' + needle + '"';
  return content.startsWith(quoted)
    && /^(?:\s+[a-z][a-z0-9_-]*(?:="[^"]*")?)*$/.test(content.slice(quoted.length));
}

export function findElements(snapshot, { needle, role, exact }) {
  const matches = [];
  let count = 0;
  for (const line of snapshot.split('\n')) {
    const row = line.trim();
    const match = /^uid=[A-Za-z0-9_-]{1,40}\s+(?:([A-Za-z][A-Za-z0-9-]*)\s+)?(.+)$/.exec(row);
    if (!match || (role && match[1]?.toLowerCase() !== role)) continue;
    const content = match[2].toLowerCase();
    if (exact ? !matchExactName(content, needle) : !content.includes(needle)) continue;
    count++;
    if (matches.length < MAX_MATCHES) {
      const bytes = Buffer.from(row);
      matches.push(bytes.length <= MAX_LINE_BYTES
        ? row : decoder.decode(bytes.subarray(0, MAX_LINE_BYTES), { stream: true }) + '…');
      // Discard any partial UTF-8 code point so the next row starts clean.
      decoder.decode();
    }
  }
  if (!count) return { text: 'No matching snapshot elements. Check the visible label or inspect the page before retrying.' };
  return { text: [`Matching snapshot elements: ${matches.length} of ${count}. Use a fresh uid from this tab.`, ...matches].join('\n') };
}
