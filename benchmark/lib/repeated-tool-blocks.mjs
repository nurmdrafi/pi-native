// Offline analysis only. Never rewrite tool output or omit diagnostic evidence.
function unindexed(text, previous, { minLines, minBytes }) {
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


// Index candidate offsets in their original order to preserve tie breaking.
export function repeatedToolBlocks(text, previous, { minLines = 4, minBytes = 200 } = {}) {
  if (!Number.isInteger(minLines) || minLines < 1) {
    return unindexed(text, previous, { minLines, minBytes });
  }
  // Avoid building an index when the original scan has very little work.
  if (text.length <= 64 && previous.length <= 4 && previous.every(value => value.length <= 128)) {
    return unindexed(text, previous, { minLines, minBytes });
  }
  const lines = text.split('\n');
  const sources = previous.map(value => value.split('\n'));
  const wanted = new Set(lines);
  const offsets = new Map();
  for (let source = 0; source < sources.length; source++) {
    const prior = sources[source];
    for (let offset = 0; offset + minLines <= prior.length; offset++) {
      const line = prior[offset];
      if (!wanted.has(line)) continue;
      if (!offsets.has(line)) offsets.set(line, []);
      offsets.get(line).push([source, offset]);
    }
  }
  const matches = [];
  for (let start = 0; start + minLines <= lines.length;) {
    let best = null;
    for (const [source, offset] of offsets.get(lines[start]) ?? []) {
      const prior = sources[source];
      let count = 0;
      while (start + count < lines.length && offset + count < prior.length &&
        lines[start + count] === prior[offset + count]) count++;
      if (count < minLines) continue;
      const bytes = Buffer.byteLength(lines.slice(start, start + count).join('\n'));
      if (bytes >= minBytes && (!best || bytes > best.bytes)) best = { start, count, bytes, source, offset };
    }
    if (best) { matches.push(best); start += best.count; }
    else start++;
  }
  return matches;
}
