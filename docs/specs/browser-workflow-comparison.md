# Compare browser-assisted UI work

Run each arm against the same small local project and approved reference
images. Browser tests passing does not establish that an agent will reproduce
a design, or that one agent uses fewer tokens than another.

## What has been verified

- [Reference-matching A/B](../../benchmark/runs/browser-evidence-ab-2026-12-16.md): real Chromium
  on desktop and mobile, including exact pixel changes and an unchanged control.
- [Live bridge smoke](../../benchmark/browser-bridge-smoke.mjs): actual Pi tool registration,
  Chrome DevTools MCP and an isolated real Chrome process. The December 16 Mac
  run opened a task tab, measured readiness and scroll bounds, captured a local
  PNG without inlining it into model context, and closed the tab. The test
  observed the existing open/close approval flow. It requires neither a model
  nor a personal browser profile.
- Personal-profile attachment from VS Code is a different check. Follow the
  [setup runbook](../../extensions/chrome-devtools-mcp/SETUP.md); report whether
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

### Frozen interaction scenario

Use a synthetic settings screen, with a mobile toolbar button clipped at
390px and a disclosure that opens but fails to close when Escape is pressed.
Freeze the corrected reference and its images before either run. Give every
candidate the same prompt: fix the clipping at 390×844 without changing the
1440×900 layout; open the disclosure by pointer and keyboard; close with
Escape and return focus to its trigger; record both viewport screenshots.
Use the same isolated scoring browser, DPR 1, fonts, theme, and synthetic
fixture. No private app, account or browser profile belongs in this task.

Before timing either product, run the independent judge against untouched
and corrected controls: the broken version must fail the expected mobile
bounds and Escape checks, while the corrected control must pass both.
Require no page-wide horizontal overflow, a fully visible toolbar button,
correct disclosure/focus state, and the same screenshot viewport state
before diffing. Repeat five fresh attempts per product, alternating order.
Save completion counts, p50 and individual latencies, browser calls,
approvals and approval wait, and in-scope artifact paths. Report tool,
provider and browser backend versions. Do not collapse built-in and CDP
Antigravity results into one row; they are distinct surfaces. Pi's existing
400-pixel synthetic calibration checks the image scorer, not this scenario
or an Antigravity benchmark.

Run `node /path/to/pi-native/benchmark/browser-keyboard-fixture.mjs`
from a project with Playwright Chromium installed for the deterministic
Escape/focus and mobile-overflow calibration. The keyboard checks are
authored in the local story JSON, not captured from live user input. Add
`"keyboard":["Escape"]` to run it after the listed clicks and
`"expectedFocus":"#toggle"` to verify focus returned to the trigger.

## Manual pilot when native app control is unavailable

From the Pi Native checkout, run
`node benchmark/browser-pilot.mjs prepare /path/to/playwright-project`.
The runner prepares one fresh synthetic workspace and a private local
reference outside that workspace. It verifies that the untouched candidate
fails before displaying the exact participant prompt. Open only the printed
workspace in the comparator. After the run, return to the Terminal and
press Enter to score the saved page against the same independent reference.
The scaffold itself never calls a model or asks for permission. See
`selftest` mode to validate both positive and negative controls without an
agent. Only use existing quota if the owner has authorized live trials.
