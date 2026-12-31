# Paired GPT Luna Low browser trial · 2026-12-31

**Verdict: no demonstrated end-to-end speedup.** User-approved one pair, eight requests per version, no provider retries and no fallback model. Exact `gpt-6-luna`, low reasoning, OpenAI Codex provider, 1,200 output-token limit per request, 90s per-request timeout. Measured using Pi's installed ModelRuntime API and archived bridge versions, not the entire interactive TUI startup/context. Same desktop 1440×900 synthetic fixture, prompt, model and allowed read/click operations except `afterFind` exposed in the candidate. Tool choice not prescribed. Real Chrome 159.0.8154.113, MCP 1.13.0, office Mac, separate fresh model sessions.

| Metric | Predecessor 92fe1fe | Candidate f8504f6 |
|---|---:|---:|
| Model requests | 4 | 5 |
| Browser calls | 3 | 4 |
| Text output bytes | 1,519 | 1,609 |
| Reported input tokens | 2,007 | 2,891 |
| Output tokens | 141 | 161 |
| Total reported tokens | 2,148 | 3,052 |
| Model elapsed | 7.37s | 8.61s |
| Browser calls elapsed | 0.580s | 0.578s |
| Task wall | 8.17s | 9.41s |
| State & geometry / final response | pass | pass |

9 requests total out of 16 approved; 9 usage reports, no provider errors or fallback, no further requests issued. Exact same final screenshot SHA-256 `8cfa4ea0dddaf5b03934916160653d1adf5a1e640656830c09783d0db3d988fc`. Both arms independently verified B selected and empty, then A selected with three attachments, visible heading and image/label geometry, exactly two clicks. Both stopped normally and reported both observed states. Synthetic evidence only.

Actual calls: predecessor `__find__ → click(includeSnapshot) → click(includeSnapshot)`; candidate `__find__ → click(includeSnapshot) → __find__ → click(includeSnapshot)`. **Neither arm chose afterFind.** Candidate 15.3% slower and 42.1% more reported tokens on this one pair. Both used the existing upstream bundled snapshot; differences are not a causal estimate, and the compact bundle was not exercised by the model. Full snapshot can be the best choice if both status and next target are needed; avoid refreshing a fresh UID already returned for the next step. Use compact afterFind for one known label, expectText for visible confirmation alone. Record actual selected calls and independent quality; do not claim the model-free reduction as live token/time savings.

The model-free replay (90/90 assertions) remains valid as a controlled mechanism test; the trial is a separate model behavior test. No model changes, native rewrite, default activation, or permission changes justified. No more model requests without approval.
