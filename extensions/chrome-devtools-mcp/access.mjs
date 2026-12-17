const inspect = new Set([
  '__inspect__', '__find__', '__region__', '__wait__', 'take_snapshot', 'take_screenshot', 'wait_for', 'get_css_styles',
]);
const interact = new Set([
  'click', 'close_page', 'drag', 'fill', 'fill_form', 'handle_dialog', 'hover', 'navigate_page',
  'press_key', 'type_text', 'resize_page', 'select_page', 'emulate',
]);
const siteActions = new Set([
  'click', 'drag', 'fill', 'fill_form', 'hover', 'press_key', 'type_text', 'resize_page', 'select_page', 'emulate',
]);

// History navigation has no known destination. Closing tabs, dialogs, and
// developer operations are not covered by routine site consent.
export function siteApprovalOrigin(tool, args, origin, destination) {
  if (tool === 'new_page') return destination;
  if (tool === 'navigate_page') {
    if (args.type === undefined || args.type === 'url') return destination;
    return args.type === 'reload' && destination === undefined ? origin : undefined;
  }
  if (siteActions.has(tool) && destination === undefined) return origin;
}

const developer = new Set([
  '__probe__', '__network__', 'evaluate_script', 'get_console_message', 'list_console_messages', 'get_network_request',
  'list_network_requests', 'lighthouse_audit', 'performance_start_trace', 'performance_stop_trace',
  'performance_analyze_insight', 'screencast_start', 'screencast_stop', 'set_logpoints', 'take_heapsnapshot',
]);

export function accessLevel(tool, args) {
  if (tool === '__list__' || tool === 'list_pages') return 'catalog';
  if (tool === 'new_page' || (tool === 'navigate_page' && args.pageId == null)) return 'open';
  if (inspect.has(tool)) return 'inspect';
  if (interact.has(tool)) return 'interact';
  if (developer.has(tool)) return 'developer';
  return 'blocked';
}

export function webOrigin(url) {
  if (typeof url !== 'string') return undefined;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
    return parsed.origin;
  } catch { return undefined; }
}

export function pageOrigin(reply, id) {
  const pages = reply.structured?.pages;
  if (Array.isArray(pages)) {
    const page = pages.find((page) => page?.id === id || page?.pageId === id);
    if (page) return webOrigin(page.url);
  }
  for (const line of (reply.text ?? '').split('\n')) {
    const match = /^\s*(?:-\s*)?(\d+):\s+(?:((?:https?):\/\/\S+)|.*?\(((?:https?):\/\/[^\s)]+)\))/.exec(line);
    if (match && Number(match[1]) === id) return webOrigin(match[2] ?? match[3]);
  }
}

export function localTaskUrl(value) {
  if (!webOrigin(value)) return undefined;
  const url = new URL(value);
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? url : undefined;
}

/** Match a local route without sending tab titles, queries or fragments to the caller.
 * If the task specifies a query or fragment, only reuse that exact state. */
export function matchingLocalPageIds(reply, target) {
  const requested = localTaskUrl(target);
  if (!requested) return [];
  const pages = Array.isArray(reply.structured?.pages)
    ? reply.structured.pages.flatMap((page) => [[page?.id ?? page?.pageId, page?.url]])
    : (reply.text ?? '').split('\n').flatMap((line) => {
        const m = /^\s*(?:-\s*)?(\d+):\s+(?:(https?:\/\/\S+)|.*\((https?:\/\/[^\s)]+)\))(?:\s*(?:\[selected\]|\(current\)))?\s*$/.exec(line);
        return m ? [[Number(m[1]), m[2] ?? m[3]]] : [];
      });
  // A repeated ID in legacy text is ambiguous, never an attachment candidate.
  const seen = new Set();
  const matches = new Set();
  for (const [id, value] of pages) {
    if (!Number.isSafeInteger(id) || id < 1) continue;
    if (seen.has(id)) {
      matches.delete(id);
      continue;
    }
    seen.add(id);
    const url = localTaskUrl(value);
    if (url?.origin === requested.origin && url.pathname === requested.pathname
      && (!requested.search || url.search === requested.search)
      && (!requested.hash || url.hash === requested.hash)) matches.add(id);
  }
  return [...matches].slice(0, 12);
}
