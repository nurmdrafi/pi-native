# Efficient live inspection

## Choose evidence for the next step

- For a real click, fill, or hover, take a snapshot to locate the target `uid`. After an action, verify the expected effect with one targeted state read. Take a fresh snapshot when the UI changes and you need new UIDs, or when the next control is unclear.
- For text, attributes, dimensions, or state, use `evaluate_script`. Batch related reads in one function and return a small object. For lists, filter in the page and return counts and a few matches rather than the DOM or full payload.
- For visual evidence, use `take_screenshot` and inspect the reported image with `piread`. DOM measurements cannot establish visual parity.
- For input behavior, use actual browser actions. A DOM `element.click()` or dispatched event is not evidence that an element was reachable by a pointer or that native scrolling worked.

Pass a callable function string in `args.function` (default `format: "function"`), not an already-invoked expression. The MCP server calls the function and serializes its result. For example, use `tool: "evaluate_script"` with:

```json
{
  "pageId": 7,
  "function": "() => ({ readyState: document.readyState, sample: document.body?.innerText.slice(0, 400) })"
}
```

## Wait for one observable state

1. Use `wait_for` for known text or an accessible name. Pass `text` as an array of alternatives and `visible: true` if visibility is the assertion. Set `timeout: 10000` (up to 15000 for a known-slow build). For an app-specific signal, poll the actual predicate in one bounded `evaluate_script` call instead of a shell loop or blind sleep.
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
