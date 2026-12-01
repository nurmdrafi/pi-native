# Harness recipe

## Skeleton

`node_modules/.cache/<name>/harness.tsx` — the real component inside copies of its real shells:

```tsx
import { createRoot } from 'react-dom/client';
import { Tabs, Card } from 'antd';
import WheelScrollRow from '@/components/Common/WheelScrollRow';

const App = () => (
  <div style={{ position: 'fixed', top: 0, right: 0, width: 400, height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <Tabs style={{ height: '100%', overflow: 'auto' }} items={[{ key: 'a', label: 'A', children: <Card><WheelScrollRow label="Chips">{pills}</WheelScrollRow></Card> }]} />
    </div>
  </div>
);
createRoot(document.getElementById('root')!).render(<App />);
(window as unknown as { __ready: boolean }).__ready = true;
```

`harness.html` next to it links the real stylesheet by relative path and loads `harness.js`. Copy the shells' inline styles verbatim from the app: a scroll container's width comes from its ancestors, and a faithful harness is what makes a negative result meaningful.

## Probe API (`probe.mjs`)

| Call | Returns / does |
| --- | --- |
| `api.waitFor('!!window.__ready')` | polls an expression until truthy |
| `api.measure('[aria-label="Chips"]')` | `{ sw, cw, ow, ch, sl, rect, children, chain }` and logs the overflow chain |
| `api.rect(selector)` | `{ x, y, w, h }` viewport coordinates |
| `api.wheel(x, y, deltaX, deltaY)` | real wheel; `deltaX`/`deltaY` in pixels |
| `api.drag(x0, y0, x1, y1)`, `api.click(x, y)` | real press, move, release |
| `api.selection()` | selected text, as a string |
| `api.evaluate(expr)`, `api.sleep(ms)` | escape hatches |

```js
export default async (api) => {
  await api.waitFor('!!window.__ready');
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
- A crashed driver leaves Chrome holding the profile's `SingletonLock`; the next launch fails with exit 21. The driver kills Chrome in `finally`; if a run was interrupted, `pkill -f <profile-dir>`.
