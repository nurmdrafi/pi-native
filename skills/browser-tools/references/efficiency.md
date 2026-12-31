# Efficient live inspection

## Choose evidence for the next step

- If you know a label, call `browser` with `{"tool":"__find__","args":{"pageId":7,"text":"Save changes"}}`. It refreshes a non-verbose snapshot and returns up to eight matching labels, roles, UIDs, and boolean states. It matches the accessible label, not an element description, URL or input value; it never includes or saves the full snapshot. Use the UID on that tab. Set `role: "button"` and `exact: true` to distinguish longer names. When multiple sections contain the same label, add `within: {role: "form", name: "Preferences"}` (exact accessible name); this refuses duplicate containers and needs structured accessibility data. Do not combine `within` with `waitMs`: Chrome’s text wait searches the whole page. Optional `waitMs` (0–5000) waits for visible text once and filters the returned snapshot; the wait itself is case-sensitive and does not filter by role. Inspect or take a full snapshot when the name is unknown or the matches are ambiguous.
- If the control label is unknown but the containing form, dialog, or landmark is known, use `__region__` with `pageId`, a role such as `form` or `dialog`, and optional exact accessible `name`. It returns up to ten actionable roles or headings with fresh UIDs, not sibling regions or input values. Use the reported `offset` for more; each call refreshes the snapshot. It refuses ambiguous regions and uses existing snapshot access.
- To click once and obtain fresh UIDs for a known next control, use `click` with `pageId`, `uid`, and `afterFind: {text: "Save changes", role: "button", exact: true}` (optional `within` as in `__find__`). It returns one bounded lookup on the same approved tab and origin. It never retries the click or returns the redirect page. No `waitMs`, `expectText`, double click, or full snapshot with this option; if the result has no match, the click was still sent. Use a targeted read before retrying. A declined/timed-out elevated operation is not automatically re-prompted for the same tab, origin and tool; only the operator can reset this via `/browser resume` or a fresh session. Each successful elevated action still needs its own approval.
- To click once and check visible text in one call, pass `expectText: "Saved"` and optional `waitMs` (1–5000, default 3000) to `click`. It checks the same approved origin, doesn’t return a snapshot, and never retries the click. Add `expectNewText: true` to check for a fresh message: if the text is already visible during a 250 ms precheck, Pi skips the click. This compares visibility before and after; it does not prove the click caused the message. Don’t combine with double click or `includeSnapshot`.
- For a real click, fill, or hover without a known label, take a non-verbose snapshot to locate the target `uid`. Request `includeSnapshot: true` when the effect and next control require multiple facts, and reuse fresh UIDs already returned for the same tab; do not repeat a lookup without a state change. For a single known label, prefer `afterFind`; for visible confirmation alone, prefer `expectText`. If a needed control is beyond the inline cap, look for its accessible name in the reported spill instead of repeating the same snapshot.
- For several routine DOM checks, send one `__probe__` call with `pageId` and up to six `checks`, e.g. `[{"selector":".row","kind":"count"},{"selector":"#save","kind":"enabled"}]`. Kinds are `count`, `visible` (layout visibility, not clickability), `enabled`, `box` (viewport x, y, width, height), `centerHit` (top-document midpoint: target, blocked, offscreen, or no-box), and `textIncludes` (requires `text`; checks the first 4096 characters). Results follow input order and return values only; null means absent or inconclusive. It uses the same approval as script evaluation.
- Before the first `evaluate_script` read, list the independent facts needed for the next decision and collect them in one scoped, bounded result: for example, readiness, whether a control is present and enabled, and a count of matching rows. Do not combine reads across an action, wait, or decision that depends on an earlier result. For repeated rows, return counts and a few bounded matches, not HTML, full attachment URLs, or raw payloads. For a URL assertion, evaluate the predicate in the page and return a boolean or count rather than the URL.
- For network debugging, try `__network__` with `pageId` and optional `resourceTypes: ["fetch","xhr"]`, `status: "failed"` (HTTP 4xx/5xx or a network error), and/or `pathIncludes: "/api/"`. It scans one page of up to 40 requests and shows at most eight IDs, methods, statuses, and paths without hosts, queries or fragments. Status and path filters apply only to that page. Follow `pageIdx` for more, or use `get_network_request` for one ID. Same approval as listing requests.
- For visual evidence, use `take_screenshot` and inspect the inline image; if a file is returned instead, use an explicitly enabled image-capable viewer. DOM measurements cannot establish visual parity.
- For input behavior, use actual browser actions. A DOM `element.click()` or dispatched event is not evidence that an element was reachable by a pointer or that native scrolling worked.

Pass a callable function string in `args.function` (default `format: "function"`), not an already-invoked expression. The MCP server calls the function and serializes its result. For example, use `tool: "evaluate_script"` with:

```json
{
  "pageId": 7,
  "function": "() => { const region = document.querySelector('main'); const button = region?.querySelector('button'); return { readyState: document.readyState, controlPresent: Boolean(button), controlEnabled: button ? !button.disabled : false, rowCount: region?.querySelectorAll('tbody tr').length ?? 0 }; }"
}
```

## Verify a frontend change

- Start with `browser` → `{"tool":"__inspect__","args":{"pageId":7}}` if you only need readiness, viewport, horizontal overflow, vertical scroll position/range (pixels), the focused element's tag, or a signal that a resource returned an HTTP error. Use the task's `ownedPage` rather than `7`. This is one read-only probe with no page copy, URLs, or images. The HTTP count covers only statuses exposed by Resource Timing; zero does not rule out failures. Use the network or console tool when you need evidence of an error or its cause.
- On a task-owned tab, check the primary flow at the intended narrow and wide widths. Use `emulate` or the isolated route for viewport changes; check actual overflow and control reachability, not just a screenshot. If the change touches motion or theming, check the relevant emulated preference too.
- For dialogs, menus, and forms, use actual key presses to check order, visible focus, dismissal, and focus return where applicable. Use a snapshot for names and roles; it is not a substitute for keyboard behavior or a full accessibility audit.
- Record the route, browser/engine, viewport, observed outcome, and screenshot path if visual evidence matters. Chrome emulation checks viewport and preferences, not Safari, Firefox, or real mobile input. Hand repeatable or cross-engine checks to Playwright.

## Recover from stale elements

When Chrome reports a stale UID after click, fill, or hover, find the intended label once with `__find__` on that same tab, then use only a fresh, unambiguous UID. If the label is unknown or ambiguous, take one fresh snapshot. A timeout is different: check whether the action took effect before retrying. For a known selector, combine `centerHit` and `enabled` to diagnose a blocked or disabled target. A midpoint hit only describes one point at the time of inspection; it does not guarantee a click will succeed.

## Wait for one observable state

1. For confirmation only, call `__wait__` with `pageId`, case-sensitive `text`, and optional `waitMs` (1–5000, default 3000). It returns only whether Chrome found visible text before the deadline, not a snapshot; it uses the same access as `wait_for`. Use `__find__` when you also need an element ID. `wait_for` returns a snapshot on success. Use it for known text or an accessible name when you need that snapshot; pass `text` as an array of alternatives and `visible: true` if visibility is the assertion. Set `timeout: 10000` (up to 15000 for a known-slow build). If you only need document readiness, call `__inspect__` once with `args: {pageId, waitForReadyMs: 3000}`. The optional wait (0–5000 ms, default 0) stops at interactive or complete, or returns `loading` at the deadline. This does not assert app hydration; use a bounded app-specific predicate when needed.
2. On timeout, inspect the current rendered state before waiting again. Check for a redirect, different copy, or layout change after `emulate`; use the console and request list when the app did not load. Only wait again if the evidence changes the state or predicate you expect.
3. If the connection failed, use the skill's live recovery procedure instead of diagnosing page readiness.

Example function body for a readiness flag (replace the predicate with the condition the task needs):

```javascript
async () => {
  const deadline = Date.now() + 10000;
  while (!window.__APP__?.isReady?.() && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return { ready: Boolean(window.__APP__?.isReady?.()) };
}
```
