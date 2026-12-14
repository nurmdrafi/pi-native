---
name: eval-harness
description: Defines and runs controlled comparisons for Pi prompts, skills, agents, or workflows. Use for repeated A/B trials, reliability checks, or measuring token savings. Not for ordinary code tests or reviewing historical usage.
disable-model-invocation: true
---

# Eval harness

For trials on this Pi checkout, follow the [shared harness rules](../harness-engineer/SKILL.md#pi-native-checkout-rules).

Adapted from ECC's eval-driven development workflow. Use the [benchmark protocol](../../benchmark/README.md) to compare one change against the current workflow.

1. **Define the trial.** Write one decision, a fixed task and input, the expected observable result, and a grader. Prefer a deterministic assertion; use a fixed rubric when the output needs judgment. Record the settings to hold equal, trial count, spend limit, and acceptance threshold before running either arm.
2. **Isolate the work.** Keep deterministic regression tests separate from model trials. Run model trials in fresh sessions. Keep runs linear unless independent lanes save time; if the user enables delegation, use [Pi's write scopes and wave checks](../../docs/subagent-orchestration.md#orchestration-rules). Use separate worktrees if parallel trials would otherwise edit the same files.
3. **Measure the result.** For each trial, record arm, outcome, deciding evidence, input and cache tokens, and wall time. Use [Pi's usage report](../../docs/native-tools.md) for completed sessions. Count a lower-token result only if it passes the same grader. Stop at the agreed budget, and label incomplete trials separately from passes and failures.
4. **Checkpoint and learn.** For an effort spanning sessions, record the baseline revision, criteria, completed trials, and next action in the [existing effort ledger](../../docs/subagent-orchestration.md#effort-ledger-and-resume), or use Pi's handoff for a one-off transfer. Keep only the evidence needed to resume; do not carry raw transcripts or reuse project notes across projects. Send recurring harness failures to [the existing learning loop](../../docs/harness-watch.md) for review before changing rules or skills.

Report baseline and candidate pass counts, token and time differences, any incomplete checks, and the decision: keep, retry with one change, or revert.
