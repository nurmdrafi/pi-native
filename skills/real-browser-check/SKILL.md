---
name: real-browser-check
description: "Proves frontend behaviour jsdom cannot exercise — layout and overflow, wheel and trackpad scrolling, mouse drag, pointer capture, text selection — in real headless Chrome through the DevTools protocol using Node's built-in WebSocket (no Playwright, no Allow click, no app login): bundles the real component into a minimal harness with the project's esbuild, sends real input, measures the layout chain and reports. Use when a UI fix passes vitest but fails or stays unverified in the browser, or a report says scroll, drag, hover or overflow 'does not work'. NOT live work in the user's Chrome (→ browser-tools), NOT reproducible e2e specs (→ playwright-tester)."
disable-model-invocation: true
---

`<skill-dir>` = this skill's directory (the `location` attribute on the injected skill tag). `scripts/` and `references/` resolve under it, never the session cwd.

# Real browser check

## Triage first

A report that a row or panel "does not scroll" is not a diagnosis. Ask one question before building anything:

- **Which input**: mouse wheel, trackpad swipe, click-drag, touch, keyboard arrows? Browsers scroll an overflow row natively for trackpad and touch, scroll it on a vertical wheel only with a handler, and never drag it with a mouse. "Wheel works, drag does not" is a missing feature, not a broken one.
- **What working looks like**: which row, roughly how many items, panel open or closed, which browser.
- **What the green tests prove**: handler logic only. jsdom has no layout (`scrollWidth` stays 0), no `PointerEvent`, no pointer capture, and a synthetic `WheelEvent` never scrolls anything.

The incident behind this rule: a brief said "horizontal scroll not working" with a list of causes; an engine-level diagnosis showed the wheel path was fine and the real gap was mouse drag. One question would have replaced an hour of rule-outs.

## Procedure

1. Static read: `rg` the component for listeners (`wheel`, `pointer`, `stopPropagation`) and the stylesheet for `overflow`, `min-width`, `user-select`; list ancestor scroll containers. None of it can be confirmed in jsdom.
2. Harness inside the project — the write gate declines `/tmp` — under `node_modules/.cache/<name>/` (gitignored, resolves the project's packages). `harness.tsx` mounts the real component inside the real library shells (same `Card`, `Tabs`, sidebar divs, same inline styles), links the real stylesheet by relative path, and sets `window.__ready = true` after `createRoot().render`.
3. Bundle: `node <skill-dir>/scripts/bundle-harness.mjs harness.tsx harness.js --repo <project-root>`.
4. Probe and run: write `probe.mjs` (`export default async (api) => {}`), then `node <skill-dir>/scripts/cdp-check.mjs --page harness.html --probe probe.mjs`. Measure with `api.measure(selector)`; send real input with `api.wheel`, `api.drag`, `api.click`.
5. Judge against the engine: `scrollWidth > clientWidth` before blaming any listener; after a wheel read the row's `scrollLeft` **and** the ancestor scroller's `scrollTop` and `window.scrollY` (edge release); after a drag `String(getSelection())` must be empty and the pressed state unchanged, while a click without movement still acts.
6. Fix, re-run the probe, and keep a jsdom test for the handler logic (local `PointerEvent` polyfill, mocked `setPointerCapture`).

Skeleton, probe API and the engine facts that bit: [references/harness-recipe.md](references/harness-recipe.md).

## Limits

- One engine. Firefox `deltaMode` and Safari passive-by-root differences need their own check.
- A page behind a login needs the real app: `browser-tools` in the user's Chrome, or a mocked `fetch` in the harness.
- `next build` shares `.next` with a running `next dev`: ask before building.
