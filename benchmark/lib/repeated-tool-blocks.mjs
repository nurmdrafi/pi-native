// Offline analysis only. Never rewrite tool output or omit diagnostic evidence.
export function repeatedToolBlocks(text, previous, { minLines = 4, minBytes = 200 } = {}) {
  const lines = text.split('\n');
  const sources = previous.map(value => value.split('\n'));
  const matches = [];
  for (let start = 0; start + minLines <= lines.length;) {
    let best = null;
    for (let source = 0; source < sources.length; source++) {
      const prior = sources[source];
      for (let offset = 0; offset + minLines <= prior.length; offset++) {
        if (prior[offset] !== lines[start]) continue;
        let count = 0;
        while (start + count < lines.length && offset + count < prior.length &&
          lines[start + count] === prior[offset + count]) count++;
        if (count < minLines) continue;
        const bytes = Buffer.byteLength(lines.slice(start, start + count).join('\n'));
        if (bytes >= minBytes && (!best || bytes > best.bytes)) best = { start, count, bytes, source, offset };
      }
    }
    if (best) { matches.push(best); start += best.count; }
    else start++;
  }
  return matches;
}
