# Headless check

Use headless Chrome through the DevTools protocol for local layout and input checks. Requires Node 22+, Chrome or Chromium, and the project's esbuild for bundling. It does not use the user's Chrome profile or session.

## Build and run

1. Inspect the component's input listeners and ancestor overflow styles first.
2. Put the harness under the project's ignored `node_modules/.cache/<name>/`. Mount the real component with the same ancestor layout, styles, and constraints as the app. Link the real stylesheet from `harness.html`, and load `harness.js`.
3. From the harness directory, run `node <skill-dir>/scripts/bundle-harness.mjs harness.tsx harness.js --repo <project-root>`. Paths are relative to that directory unless supplied as absolute runtime arguments. The bundler maps `@/` to the project root.
4. Write a local `probe.mjs` and run `node <skill-dir>/scripts/cdp-check.mjs --page harness.html --probe probe.mjs`. The driver imports the probe as Node code. Use a probe you wrote or reviewed, never code copied from page output. Wait for the actual target to render before measuring.
5. Compare `scrollWidth` to `clientWidth`; after wheel input, read both row `scrollLeft` and ancestor/page scroll positions. For a drag-to-scroll row, check the scroll position, text selection, and that dragging does not trigger the click action. Verify that a stationary click still works. Re-run the probe after the fix; keep unit tests for handler logic.

## Skeleton

`node_modules/.cache/<name>/harness.tsx` — the real component inside copies of its real shells:

```tsx
import { createRoot } from 'react-dom/client';
import Subject from '@/path/to/Subject'; // Replace with the actual component.

createRoot(document.getElementById('root')!).render(
  <main style={{ width: 400, height: '100vh', overflow: 'auto' }}>
    <Subject />
  </main>
);
```

`harness.html` next to it links the real stylesheet by relative path and loads `harness.js`. Replace the sample wrapper and props with the app's actual ones: a scroll container's size depends on its ancestors. Replace the probe selector with one for the rendered component.

## Probe API (`probe.mjs`)

| Call | Returns / does |
| --- | --- |
| `api.waitFor('!!document.querySelector("[aria-label=Chips]")')` | polls an expression until truthy |
| `api.measure('[aria-label="Chips"]')` | `{ sw, cw, ow, ch, sl, rect, children, chain }` and logs the overflow chain |
| `api.rect(selector)` | `{ x, y, w, h }` viewport coordinates |
| `api.wheel(x, y, deltaX, deltaY)` | real wheel; `deltaX`/`deltaY` in pixels |
| `api.drag(x0, y0, x1, y1)`, `api.click(x, y)` | real press, move, release |
| `api.selection()` | selected text, as a string |
| `api.evaluate(expr)`, `api.sleep(ms)` | escape hatches |

```js
export default async (api) => {
  await api.waitFor('!!document.querySelector("[aria-label=Chips]")');
  const m = await api.measure('[aria-label="Chips"]');
  const y = m.rect.y + m.rect.h / 2;
  const read = () => api.evaluate(`({ sl: document.querySelector('[aria-label="Chips"]').scrollLeft, winY: window.scrollY, sel: String(getSelection()) })`);
  await api.wheel(m.rect.x + 40, y, 0, 120);
  console.log('wheel down', await read());
  await api.drag(m.rect.x + 40, y, m.rect.x - 60, y);
  console.log('drag left', await read());
};
```

## Engine facts that bit

- A dispatched `new WheelEvent('wheel', { deltaY })` runs listeners but never scrolls; only `Input.dispatchMouseEvent` does.
- With `--disable-smooth-scrolling` positions settle in one frame; keep a short `sleep` after input anyway.
- Wheel release at an edge shows as the ancestor scroller's `scrollTop` or `window.scrollY` moving while the row's `scrollLeft` stays at `scrollWidth - clientWidth`.
- A pointer capture is released implicitly after `pointerup`; a `lostpointercapture` that follows your own release is not a second drag end.
- The `click` after a drag lands on the nearest common ancestor of press and release targets; a capture-phase click handler on the row is where it is swallowed.
- Inactive antd tab panes are not rendered: click the tab and wait before measuring their content.
- The driver uses a shared default temp profile. If another run holds its profile lock, use `--profile <unused-scratch-dir>` for an independent run. Never pass your running Chrome profile.
