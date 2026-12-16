# Compare browser-assisted UI work

Run each arm against the same small local project and approved reference
images. Browser tests passing does not establish that an agent will reproduce
a design, or that one agent uses fewer tokens than another.

## What has been verified

- [Reference-matching A/B](runs/browser-evidence-ab-2026-12-16.md): real Chromium
  on desktop and mobile, including exact pixel changes and an unchanged control.
- [Live bridge smoke](browser-bridge-smoke.mjs): actual Pi tool registration,
  Chrome DevTools MCP and an isolated real Chrome process. The December 16 Mac
  run opened a task tab, measured readiness and scroll bounds, captured a local
  PNG without inlining it into model context, and closed the tab. The test
  observed the existing open/close approval flow. It requires neither a model
  nor a personal browser profile.
- Personal-profile attachment from VS Code is a different check. Follow the
  [setup runbook](../extensions/chrome-devtools-mcp/SETUP.md); report whether
  the tab picker opens, not the URLs or tab contents.

With the repository's pinned MCP dependency installed, run the opt-in smoke:

```sh
node benchmark/browser-bridge-smoke.mjs /path/to/chrome-headless-shell
```

## Matched agent run

1. Pick one approved screen, for example a responsive portfolio section.
   Store its expected desktop and mobile PNGs outside the two working copies.
   Use 1440×900 and 390×844 at DPR 1, with fixed fonts, theme, data, and browser
   build. Use a separate, unchanged local reference app to capture them.
2. Create two isolated worktrees of the same intentionally off-reference app
   commit. Give both agents the same reference PNGs, instructions, permitted
   local app URL and stopping conditions. Start fresh sessions and use the
   same budgets or record any difference. Neither agent gets to replace the
   reference. If model providers differ, label this an end-to-end workflow
   comparison, not a browser-only speed or cost comparison.
3. Ask each to bring both viewports into agreement with the reference and
   verify one user interaction. Keep access local; no signed-in sites or
   personal profiles. Save diffs only in the assigned worktree.
4. Score both worktrees with the same isolated runner and original references:
   `node /path/to/pi-native/scripts/pi-browser.mjs evidence http://localhost:3000 --baseline /path/to/reference`.
   Record per-viewport exact pixel mismatch, bounds, pass/fail and whether the
   interaction passed. In both arms use the same starting viewport state.
5. Record elapsed time, edits, browser calls, approval count, screenshot
   attachments and output size. Use reported prompt, cached and generated
   tokens only when both systems expose comparable counts. Record unavailable
   metrics as unavailable; don't estimate one agent's billed tokens from
   another agent's character counts. Repeat matched trials from a clean
   checkout before drawing a conclusion.

[Antigravity's browser documentation](https://antigravity.google/docs/browser/)
describes browser and screenshot workflows; [its walkthrough
docs](https://antigravity.google/docs/walkthrough/) describe shareable evidence.
Those are capability references, not a measurement of this task. An
Antigravity run has not yet been scored against the same reference.
