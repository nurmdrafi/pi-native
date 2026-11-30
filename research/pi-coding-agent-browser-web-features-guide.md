# Pi Coding Agent — Browser & Web Development Feature Blueprint

> Research-backed guide for implementing Antigravity- and Codex-class capabilities in a custom coding agent (Pi).  
> Focus: tools, mechanisms, workflows that make high models succeed at web development + browser tasks.

**Last updated:** 2026-11-30 (§10 harness gap analysis added)  

---

## 1. Core Insight: Model ≠ Agent Performance

High model capability is necessary but **not sufficient**. Performance collapses when the harness lacks:

- Reliable browser observation + actuation
- Structured verification loops
- Transparent intermediate deliverables (Artifacts)
- Clear planner → executor handoff
- Security boundaries and human-in-the-loop gates

**Design principle for Pi:** Treat the agent as a *closed-loop system* (Plan → Act → Observe → Verify → Repair), not a pure code generator.

---

## 2. Essential Feature Categories

### 2.1 Browser Control & Observation Layer

**Must-have primitives (minimum viable set):**

| Capability | Description | Priority |
|------------|-------------|----------|
| Navigate | Open URL, wait for network idle / load | Critical |
| Click / Hover / Drag | Element targeting (selector, role, visual/semantic) | Critical |
| Type / Fill / Select | Form interaction | Critical |
| Screenshot | Viewport + full-page PNG | Critical |
| DOM / Accessibility Snapshot | Structured page state (not just pixels) | Critical |
| Console & Network Logs | Errors, failed requests, key responses | High |
| Viewport Resize | Responsive testing | High |
| Script Evaluation | Controlled `evaluate` (with policy) | Medium–High |
| Performance Trace / Lighthouse | Optional but powerful for debugging | Medium |
| Session Recording (WebM/MP4) | Optional visual evidence | Medium |

**Recommended architecture options for Pi:**

1. **Chrome DevTools Protocol (CDP)** via Playwright or Puppeteer (most flexible).
2. **Playwright MCP** or **Chrome DevTools MCP** (standardized tool surface).
3. **Isolated in-app browser** (like Codex in-app browser) for clean local-dev verification.
4. **Real Chrome profile** (via remote debugging / Browser Harness style) for authenticated flows — use carefully with allowlists.

**Key design decisions:**

- Prefer **accessibility tree + screenshots** over pure pixel/coordinate clicking when possible (more robust).
- Keep browser subagent context **isolated** from main conversation context (prevents context pollution from large DOM snapshots).
- Default browser model can be a faster/cheaper model; escalate only when needed.

### 2.2 Verification & Closed-Loop Workflow

Implement an explicit loop:

```
Goal / Acceptance Criteria
    ↓
Plan (Artifact)
    ↓
Code Changes
    ↓
Start Dev Server (if needed)
    ↓
Browser Actuation + Observation
    ↓
Verify against criteria (screenshots, console, network, DOM assertions)
    ↓
If fail → Repair plan or code → re-verify
    ↓
Walkthrough / Final Artifact + Diffs
```

**Required mechanisms:**

- Explicit acceptance criteria in the plan.
- Automatic or agent-triggered re-verification after fixes.
- Evidence collection (screenshots, console errors, network failures, test exit codes).
- Human approval gates for high-risk actions or before final apply.

### 2.3 Artifacts System (Transparency & Steering)

Artifacts turn ephemeral agent actions into reviewable, steerable deliverables.

**Recommended Artifact types for Pi:**

- Implementation Plan (Markdown checklist / structured steps)
- Code Diffs (with line-level comments support)
- Walkthrough (summary of what changed + verification proofs)
- Screenshots / Browser recordings
- Architecture diagrams (Mermaid)
- Test reports / terminal output
- Interactive UI previews (optional)

**Workflow benefits:**

- Asynchronous human review
- Ability to comment / redirect before files are written
- Audit trail of agent reasoning and verification

### 2.4 Multi-Agent / Orchestration Patterns

Useful patterns observed in production systems:

- **Planner + Executor** (e.g. strong planner model + fast executor like Hydrogen)
- **Browser Subagent** (specialized, isolated context)
- **Parallel subagents** (frontend + tests + research)
- **Reviewer / Critic agent** that inspects the Artifact before acceptance

For Pi: Start simple (main agent + dedicated browser tool/subagent), then add planner/executor split if long-horizon tasks dominate.

### 2.5 Tooling Surface (MCP, Skills, Rules)

- Expose browser tools via **MCP** (or equivalent) so the model can call them reliably.
- Support **Skills** (SKILL.md style folders of instructions) for domain knowledge (Modern Web, accessibility, design systems).
- Support project-level **AGENTS.md / rules** that constrain behavior, stack preferences, and verification requirements.
- Prefer structured tool schemas with clear descriptions, when-to-use guidance, and safety notes.

### 2.6 Security & Policy Layer (Non-negotiable)

Implement layered controls:

- **Allowlist / Denylist** for origins (localhost default + explicit approval for others)
- Isolated browser profile (do not share personal cookies/sessions by default)
- Action categories with different approval levels (navigate/click vs form submit vs download vs eval)
- Explicit human confirmation for consequential actions
- Quotas / limits (max navigations, max run time, max screenshots)
- Audit log of all browser actions and tool calls

---

## 3. Recommended Minimum Architecture for Pi (Web + Browser Focus)

```
┌─────────────────────────────────────────────────────────┐
│                    Pi Main Agent                        │
│  (Planner / Orchestrator / Code Editor)                 │
└──────────────┬──────────────────────────┬───────────────┘
               │                          │
               ▼                          ▼
┌──────────────────────────┐   ┌──────────────────────────┐
│   Browser Subagent       │   │   Terminal / File Tools  │
│   (Isolated context)     │   │                          │
│   - CDP / Playwright     │   │                          │
│   - Screenshots          │   │                          │
│   - DOM / A11y snapshot  │   │                          │
│   - Console / Network    │   │                          │
└──────────────┬───────────┘   └──────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────┐
│              Artifacts Store + Review UI                │
│  Plans · Diffs · Screenshots · Walkthroughs · Evidence  │
└─────────────────────────────────────────────────────────┘
```

**Core loops to implement first:**

1. Code change → start server → open browser → verify → fix loop
2. Plan → Artifact → human/agent review → execute
3. Browser observation → evidence → decision (pass/fail/repair)

---

## 4. Practical Implementation Checklist for Pi

### Phase 1 — Foundation
- [ ] Browser connection (Playwright or CDP)
- [ ] Core tools: navigate, click, fill, screenshot, get_console, get_network
- [ ] Isolated context for browser observations
- [ ] Basic allowlist (localhost + user-approved domains)
- [ ] Simple verification loop after code changes

### Phase 2 — Reliability & Transparency
- [ ] Accessibility / DOM snapshot tool
- [ ] Artifacts (plan, diff, walkthrough, screenshots)
- [ ] Explicit acceptance criteria + re-verification
- [ ] Human-in-the-loop approval for risky actions
- [ ] Session recording (optional)

### Phase 3 — Advanced
- [ ] Full CDP domains (Performance, Network details, DOM inspection)
- [ ] Lighthouse / performance audits
- [ ] Parallel subagents
- [ ] Skills / Modern Web Guidance style knowledge
- [ ] Planner–Executor model routing
- [ ] Visual regression / baseline comparison

### Phase 4 — Production Hardening
- [ ] Strong policy engine (origins, actions, approvals)
- [ ] Audit logging
- [ ] Quota & cost controls
- [ ] Error recovery and graceful degradation when browser tools fail
- [ ] Multi-surface support (CLI, IDE extension, desktop)

---

## 5. Common Failure Modes to Avoid (Learned from Antigravity + High Models)

1. **No observation channel** → model invents success.
2. **Screenshots only, no structured state** → brittle element targeting.
3. **Browser context pollutes main context** → context window explosion / lost focus.
4. **No verification criteria** → agent stops too early.
5. **Missing repair loop** → one-shot attempts fail on first UI issue.
6. **Over-permissive browser access** → security & trust problems.
7. **No Artifacts** → human cannot steer or audit efficiently.
8. **Tool descriptions too vague** → model calls wrong tools or loops.

---

## 6. Suggested Tool Schema Patterns (for Pi)

Keep tool descriptions **precise** and include guidance:

- What the tool does
- When to use it vs alternatives
- Required parameters
- Safety notes / side effects
- Expected output format

Example high-value tools:

- `browser_navigate`
- `browser_snapshot` (a11y tree preferred)
- `browser_screenshot`
- `browser_click` / `browser_fill`
- `browser_console_messages`
- `browser_network_requests`
- `browser_evaluate` (gated)
- `start_dev_server`
- `run_tests`
- `create_artifact` / `update_artifact`
- `request_human_review`

---

## 7. Reference URLs (All Collected)

### Google Antigravity Official & Docs
- https://antigravity.google/
- https://antigravity.google/product/
- https://antigravity.google/docs/home/
- https://antigravity.google/docs/ide/overview/
- https://antigravity.google/docs/ide/browser/
- https://antigravity.google/docs/commands/browser/
- https://antigravity.google/docs/browser.md
- https://antigravity.google/docs/artifacts/
- https://antigravity.google/docs/cli/artifacts
- https://antigravity.google/docs/features/
- https://antigravity.google/blog/introducing-google-antigravity/
- https://antigravity.google/blog/gemini-4-hydrogen-in-google-antigravity/
- https://antigravity.google/blog/gemini-4-neon-in-google-antigravity/
- https://antigravity.google/blog/mcp-apps-in-antigravity/
- https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-hydrogen/
- https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-hydrogen-builders/
- https://developers.googleblog.com/gemini-hydrogen-for-robotics/
- https://codelabs.developers.google.com/building-with-google-antigravity
- https://codelabs.developers.google.com/getting-started-google-antigravity
- https://codelabs.developers.google.com/codelabs/beyond-vibe-coding-for-the-web
- https://docs.flutter.dev/ai/antigravity
- https://developer.chrome.com/blog/agent-ready-toolkit

### Antigravity Guides & Deep Dives
- https://flaviocopes.com/antigravity/
- https://better-design.com/blog/google-antigravity
- https://founderz.com/blog/google-antigravity/
- https://www.kdnuggets.com/google-antigravity-ai-first-development-with-this-new-ide
- https://www.infoworld.com/article/4231494/hands-on-agentic-development-with-googles-antigravity-ide.html
- https://antigravitylab.net/en/articles/antigravity/browser-sub-agent-practical-guide
- https://antigravitylab.net/en/articles/agents/antigravity-browser-agent-e2e-testing
- https://antigravitylab.net/en/articles/tips/vibe-coding-reliability-antigravity-artifacts-guide
- https://www.aiposthub.com/antigravity-browser-use-frontend-qa-automation-2026/
- https://www.cosmiclearn.com/antigravity/browser-subagent-intro.php
- https://www.cosmiclearn.com/antigravity/walkthroughs-diffs.php
- https://torchtree.com/en/post/gemini-4-antigravity-model-guide/
- https://ahmetbalaman.com/en/blog/what-is-antigravity-orchestrator-carbon-hydrogen-en/
- https://www.emanuelebartolesi.com/resources/antigravity
- https://alteroid.com/google-antigravity-app-guide/
- https://agents.dancingteeth.net/tools/antigravity
- https://amplifying.ai/coding-agents/antigravity
- https://discuss.ai.google.dev/t/gemini-4-hydrogen-best-model-on-antigravity-yet/205696

### OpenAI Codex & Browser Use
- https://developers.openai.com/codex/app/features
- https://developers.openai.com/codex/app/browser
- https://developers.openai.com/codex/use-cases/collections/web-development
- https://developers.openai.com/codex/use-cases/frontend-designs/
- https://developers.openai.com/codex/use-cases/browser-games
- https://csarko.sh/research/how-codex-embeds-its-browser
- https://byteiota.com/codex-browser-developer-mode-cdp/
- https://dev.classmethod.jp/articles/codex-app-cdp-chatgpt/
- https://www.youtube.com/watch?v=bhgYFRZLyKI
- https://x.com/OpenAIDevs/status/2065226355495895521
- https://x.com/OpenAIDevs/status/2052481136971125158
- https://community.openai.com/t/how-do-i-get-codex-to-use-the-browser/1373178
- https://learn.chatgpt.com/docs/browser.md

### Browser Tooling & MCP Ecosystem
- https://browser-use.com/codex-browser
- https://github.com/browser-use/browser-harness
- https://pypi.org/project/browser-harness/
- https://glama.ai/mcp/servers/hashan-lakshitha/antigravity-browser-operator/tools/browser_screenshot
- https://glama.ai/mcp/servers/ohaoz/chrome-use-mcp
- https://code.visualstudio.com/docs/agents/run/browser-tools
- https://hyscaler.com/insights/how-to-use-agent-browser/
- https://clawbrowser.ai/blog/how-to-build-ai-agent-with-browser/
- https://towardsdatascience.com/giving-an-llm-agent-a-browser/
- https://bizstack.tech/how-to-give-your-coding-agent-browser-access-without-handing-it-everything/
- https://www.kunalganglani.com/blog/build-browser-ai-agent

### Comparisons & Related Analysis
- https://www.goodvibecode.com/compare/antigravity-vs-codex
- https://antigravitylab.net/en/articles/antigravity/antigravity-vs-codex-comparison-2026
- https://www.eigent.ai/blog/antigravity-vs-codex
- https://devumair.com/updates/claude-code-codex-and-antigravity-for-web-development
- https://www.xda-developers.com/i-asked-claude-code-antigravity-and-codex-to-build-the-same-game-and-only-one-made-something-i-wanted-to-keep-playing/
- https://www.xda-developers.com/claude-code-codex-antigravity-build-same-chrome-extension-one-was-keeper/
- https://aitoolsreview.co.uk/video/gpt-6-2-sol-vs-antigravity-hydrogen
- https://www.chromegeek.com/openai-gpt-models-google-antigravity-cloud/
- https://aiagentnews.io/stories/openai-s-gpt-6-1-models-are-coming-to-google-cloud-and-antigravity
- https://www.ai-daily.news/articles/openai-brings-gpt-6-models-to-google-cloud-antigravity-comin
- https://enjoy.dev/blog/antigravity-other-models/
- https://ai.win10.support/gemini-4-hydrogen-vs-flash-coding-test/
- https://alphasignal.ai/news/google-s-gemini-4-hydrogen-turns-robot-arm-setup-from-weeks-to-hours
- https://www.humanoidsdaily.com/news/gemini-4-hydrogen-robotics-antigravity-plugin
- https://paidfreedroid.com/2026/11/google-launches-gemini-4-hydrogen-everyday-coding-agentic-model-antigravity-benchmarks.html
- https://github.com/Jakevin/codex-bridge-antigravity

### Additional Useful Context
- https://cloud.google.com/blog/topics/developers-practitioners/how-to-build-durable-agentic-systems-with-google-antigravity-from-instructions-to-loops
- https://www.youtube.com/watch?v=mogYbZ4CFB8 (Modern Web Guidance + DevTools for agents)
- https://www.youtube.com/watch?v=kyhw-v_iVf0 (Gemini 4 Hydrogen in Antigravity)
- https://www.youtube.com/watch?v=Is2NHa7awWY (WebMCP)

---

## 8. How to Use This Document for Pi

1. **Prioritize Phase 1** (browser primitives + verification loop). This alone fixes most “high model, poor results” cases.
2. Implement **Artifacts early** — they dramatically improve steerability and trust.
3. Treat browser tools as a **first-class subagent** with isolated context.
4. Encode acceptance criteria and re-verification as mandatory workflow steps.
5. Add security policy before enabling real-Chrome or authenticated sessions.
6. Continuously measure: task success rate, average repair cycles, human intervention frequency, and evidence quality.

---

## 9. Next Steps Recommendation

The Pi harness inventory and gap analysis are in §10. From that, this document can be turned into:

- Concrete tool schemas
- Architecture diagrams
- Implementation roadmap with milestones
- Sample AGENTS.md / SKILL.md templates
- Evaluation harness for browser/web tasks

---

---

## 10. Pi Harness Gap Analysis (2026-11-30)

Audited against §2–§4. Inventory first, then coverage, then ranked gaps. Paths are under `~/.pi/agent/`.

### 10.1 What exists today

| Asset | Location | Invocation | Covers |
|---|---|---|---|
| chrome-devtools-mcp 1.13.0 — 33 tools: `navigate_page`, `take_snapshot`, `take_screenshot`, `click`/`fill`/`fill_form`/`drag`/`hover`, `list_console_messages`, `list_network_requests`, `evaluate_script`, `resize_page`, `emulate`, `lighthouse_audit`, `performance_*_trace`, `screencast_start/stop`, `wait_for` | `extensions/chrome-devtools-mcp/` (`SETUP.md`, `mcp-bridge.mjs`, `mcp-client.mjs`, `mcp-drive.mjs`) | **Shell only**: `node mcp-client.mjs 'take_snapshot:{}'` via `pibash`. No `index.ts`, so not a loaded extension. Builtin MCP is disabled (`settings.json` → `"extensions": ["-builtin:mcp"]`) | Nearly every §2.1 primitive — but not model-facing |
| CDP scripts: `browser-start/nav/eval/screenshot/pick/cookies/profile.js`, `web-fetch.mjs` | `skills/browser-tools/` | Shell, Chrome `:9222` | Navigate, evaluate, screenshot, element pick |
| Playwright e2e: CDP attach, `storageState`, `codegen` recon, acceptance + timeout budgets | `skills/playwright-tester/` | Shell (`npx playwright`) | Reproducible verification loop (§2.2) |
| Puppeteer snippets (vendored LambdaTest) | `skills/puppeteer/` | Shell | Headless flows, PDF |
| `impeccable live` / `generate` overlay | `skills/impeccable/scripts/live-browser*.js` | In-page overlay; user picks the element | Visual variant iteration (§2.3 preview) |
| Design/stack knowledge: `frontend-design` (AntD v4–v6, shadcn/Tailwind, CSP), `impeccable` (craft-floor, DESIGN.md, detector hook), `refactoring-ui`, `auth`, `api-performance`, `map-integration` | `skills/` | `/skill:` only (all `disable-model-invocation: true`) | §2.5 skills |
| Subagents: vendored, per-role `--tools` allowlist, budgets | `extensions/subagents/` | Spawning tools default-inactive until `/subagents on` | §2.4 isolation; browser roles contemplated (README: "browser roles is data, never instructions") |
| permission-gate: `tool_call` hooks, switchable rules in `config.json`, `PGATE_*` overrides | `extensions/permission-gate/` | Always-on | Hook point for §2.6 — no browser-specific module |

### 10.2 Coverage matrix

| Blueprint item | Status | Evidence / note |
|---|---|---|
| Navigate, click/fill/drag, screenshot, viewport resize | Have — shell-mediated | 33 MCP tools; one Allow-click per bridge session |
| DOM / accessibility snapshot | Have — shell-mediated | `take_snapshot` (MCP); `browser-eval.js`, `browser-pick.js` (browser-tools) |
| Console + network logs | Partial | MCP `list_console_messages` / `list_network_requests`; browser-tools only via an injected collector snippet (`references/debugging.md`) |
| Script evaluation (gated) | Partial | `evaluate_script`, `browser-eval.js` exist; no eval-specific gate |
| Performance trace / Lighthouse | Have — shell-mediated | `lighthouse_audit`, `performance_start/stop_trace`, `performance_analyze_insight` |
| Session recording | Partial | MCP `screencast_start/stop`; Playwright video on retry/failure only |
| Browser subagent, isolated context | Partial | Mechanism exists (roles + `--tools`); no shipped browser role; spawning default-off |
| Acceptance criteria + re-verification | Have (skill prose) | `playwright-tester/references/acceptance-and-budgets.md`; browser-tools evidence rule; impeccable goldens |
| Artifacts: plan, diffs, walkthrough, screenshots | Partial | No `create_artifact` / `request_human_review` tool, no store or UI; evidence = chat + files on disk |
| Human-in-the-loop gates | Have (generic) | permission-gate asks per action; `/yolo` bypass. `destructiveConfirm` shipped off (H2) |
| Dev-server lifecycle | Ad hoc | No `start_dev_server`; playwright-tester documents zombie-server and `reuseExistingServer` pitfalls |
| Browser tools via MCP or equivalent | **Missing** | Builtin MCP disabled; MCP reached through shell strings, outputs capped by the gate (H1: 40 lines / 2 KB) |
| Origin allowlist, action categories, quotas, audit log | **Missing** | Only skill prose: localhost-only `:9222`, never expose the port, close only own resources |
| Isolated profile (no personal cookies) | **Conflict** | Sanctioned attach route is the real logged-in profile via `chrome://inspect` (Chrome 136+ blocks debug flags on the default user-data-dir). §2.6 says isolate — needs an explicit decision |
| Planner → executor routing | Not shipped | Roles support per-role model/budget; no default browser or planner role |
| Modern Web / WebMCP / agent-ready toolkit knowledge | **Missing** | No mentions in `skills/` or `docs/` |

### 10.3 Ranked gaps

1. **Browser tools are not model-facing.** Every call is a shell string with JSON in argv, parsed stdout, and the H1 output cap. This is §5 failure mode 8 (vague tool surface → wrong calls, loops) and the single largest gap: the §2.1 primitives all exist; the model simply cannot call them as tools.
2. **No browser policy layer.** permission-gate has the hook wiring and the `config.json` switch pattern but no origin/action/quota module, and the real-profile route contradicts §2.6's isolation default.
3. **No isolated browser role.** DOM snapshots flow through the main context; the subagents `--tools` allowlist would fix §5 failure mode 3.
4. **Artifacts are implicit.** Plans, walkthroughs and screenshots have no defined home, so steering and audit depend on the transcript.
5. **Dev-server ownership and console/network collection are prose-heavy**, re-derived per task instead of one script.
6. **No current-web knowledge skill** for what agents should expect from sites (agent-ready toolkit, WebMCP).

### 10.4 Recommended sequence (reusing existing assets)

1. **Make the MCP tools native.** Add `extensions/chrome-devtools-mcp/index.ts` + `pi-tools.json` following the `pibash`/`piread` pattern (`docs/native-tools.md`), registering the 33 tools with descriptions that state what / when vs alternatives / params / side effects / output shape. Keeps permission-gate in the loop and the prefix stable. Alternative: re-enable `builtin:mcp` with a server entry — fewer lines, but tool definitions join the model-visible prefix and bypass the native-tool conventions. Decision needed.
2. **Add a `browser` module to permission-gate**: origin allowlist (localhost default), action tiers (navigate/click < fill/submit < download/eval), per-session quotas, NDJSON audit log. Record the real-profile policy explicitly.
3. **Ship a browser subagent role** in `extensions/subagents` with `--tools` = browser tools + `pibash` only.
4. **Define an artifacts convention**: `artifacts/<task-id>/` with an append-only `manifest.ndjson` (plan, diffs, evidence paths, verification results) and a walkthrough template. No UI.
5. **Promote the browser-tools collector and dev-server ownership into scripts** (`console-network.js`; `dev-server.js` with health check and one-owner rule).
6. **Add a "current web for agents" reference** to `frontend-design` or `browser-tools` covering the agent-ready toolkit and WebMCP.

---

*This guide synthesizes public documentation, product blogs, technical deep-dives, and observed agent behavior patterns from Google Antigravity and OpenAI Codex as of late 2026.*
