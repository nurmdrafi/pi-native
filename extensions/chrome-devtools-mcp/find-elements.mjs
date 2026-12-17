// Keep known-label lookup small enough to avoid a spill by construction.
const MAX_MATCHES = 8;
const MAX_LINE_BYTES = 160;
const decoder = new TextDecoder('utf-8');

export function findText(value) {
  if (typeof value !== 'string') return;
  const text = value.trim();
  if (text.length > 0 && text.length <= 120 && !/[\x00-\x1f\x7f]/.test(text)) return text.toLowerCase();
}

export function findElements(snapshot, text) {
  const needle = findText(text);
  if (!needle) return { error: 'invalid-browser-lookup', remedy: 'pass literal label text (1–120 characters)' };
  const matches = [];
  let count = 0;
  for (const line of snapshot.split('\n')) {
    const row = line.trim();
    if (!/^uid=[A-Za-z0-9_-]{1,40}\s/.test(row) || !row.toLowerCase().includes(needle)) continue;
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
