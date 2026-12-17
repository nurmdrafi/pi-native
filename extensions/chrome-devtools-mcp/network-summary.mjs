const PAGE_SIZE = 40;
const MAX_ROWS = 8;
const HTTP_STATUS = /^[1-5]\d{2}$/;
const NET_ERROR = /^net::ERR_[A-Z0-9_]{1,36}$/;

export function parseNetworkQuery(args) {
  const { pageId, pageIdx = 0, resourceTypes, status, pathIncludes } = args;
  if (!Number.isSafeInteger(pageId) || pageId < 1 ||
      !Number.isSafeInteger(pageIdx) || pageIdx < 0 || pageIdx > 10_000 ||
      (resourceTypes !== undefined && (!Array.isArray(resourceTypes) || resourceTypes.length > 8 ||
        resourceTypes.some((type) => typeof type !== 'string' || !/^[a-z]{1,24}$/.test(type)))) ||
      (status !== undefined && !(typeof status === 'number' && Number.isInteger(status) && HTTP_STATUS.test(String(status))) &&
        !['4xx', '5xx', 'failed', 'pending'].includes(status)) ||
      (pathIncludes !== undefined && (typeof pathIncludes !== 'string' || !/^[^?#\s\x00-\x1f\x7f]{1,100}$/.test(pathIncludes))) ||
      Object.keys(args).some((key) => !['pageId', 'pageIdx', 'resourceTypes', 'status', 'pathIncludes'].includes(key))) return;
  return { upstream: { pageId, pageIdx, pageSize: PAGE_SIZE, ...(resourceTypes?.length ? { resourceTypes } : {}) }, status, pathIncludes };
}

function parseLegacy(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('## Network requests');
  if (start < 0) return;
  const network = [];
  let hasNext = false;
  let recognized = false;
  let unparsed = 0;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    if (line === "Invalid page number provided. Showing first page.") return { invalidPage: true };
    if (line === 'No requests found.') recognized = true;
    if (/^Next page: \d+$/.test(line)) hasNext = true;
    if (!line.startsWith('reqid=')) continue;
    recognized = true;
    const row = /^reqid=(\d+) ([A-Z]{1,12}) (\S+) \[([^\]]+)\](?: \[selected in the DevTools Network panel\])?$/.exec(line);
    if (row) network.push({ requestId: Number(row[1]), method: row[2], url: row[3], status: row[4] });
    else unparsed++;
  }
  if (recognized) return { network, hasNext, unparsed };
}

export function summarizeNetwork(reply, query) {
  const source = Array.isArray(reply.structured?.networkRequests)
    ? { network: reply.structured.networkRequests, hasNext: reply.structured.pagination?.hasNextPage === true, invalidPage: reply.structured.pagination?.invalidPage === true, unparsed: 0 }
    : parseLegacy(reply.text ?? '');
  if (!source) return { error: 'browser-network-unparsed', remedy: 'use a small list_network_requests page instead' };
  if (source.invalidPage) return { error: 'browser-network-page-out-of-range', remedy: 'start at pageIdx 0' };
  const rows = [];
  let count = 0;
  let skipped = source.unparsed;
  for (const row of source.network.slice(0, PAGE_SIZE)) {
    if (!Number.isSafeInteger(row?.requestId) || row.requestId < 1 || typeof row.method !== 'string' ||
        !/^[A-Z]{1,12}$/.test(row.method) || typeof row.url !== 'string') { skipped++; continue; }
    let url;
    try { url = new URL(row.url); } catch { skipped++; continue; }
    if (!['https:', 'http:', 'ws:', 'wss:'].includes(url.protocol)) { skipped++; continue; }
    const raw = String(row.status);
    const status = HTTP_STATUS.test(raw) || NET_ERROR.test(raw) || raw === 'pending' ? raw : 'unknown';
    const filter = query.status;
    if (filter === 'failed' ? !(status.startsWith('4') || status.startsWith('5') || NET_ERROR.test(status))
        : filter === '4xx' || filter === '5xx' ? !status.startsWith(filter[0])
          : filter !== undefined && status !== String(filter)) continue;
    if (query.pathIncludes && !url.pathname.includes(query.pathIncludes)) continue;
    count++;
    if (rows.length === MAX_ROWS) continue;
    const path = url.pathname.length > 120 ? url.pathname.slice(0, 120) + '…' : url.pathname;
    rows.push(`reqid=${row.requestId} ${row.method} [${status}] ${path}`);
  }
  skipped += Math.max(0, source.network.length - PAGE_SIZE);
  const summary = [
    `Network page ${query.upstream.pageIdx + 1} only: showing ${rows.length} of ${count} matches.`,
    source.hasNext ? `More requests: set pageIdx to ${query.upstream.pageIdx + 1}.` : '',
    skipped ? `${skipped} rows skipped (unreadable, non-web, or over budget).` : '',
  ].filter(Boolean);
  return { text: [...summary, ...rows].join('\n') };
}
