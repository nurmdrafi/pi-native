---
description: "Diagnose a failure or reason through a risky change without editing"
argument-hint: "<problem or decision>"
---

# Diagnose before changing

## Evidence and cause

- Define the failure or decision and the observation that would count as success. Start with a failing check, log, or diff. Identify what changed and search affected callers before proposing a fix.
- Separate verified facts, assumptions, and unknowns. Name the most plausible cause, one alternative, and the smallest check that distinguishes them. Use available evidence before asking.

## Constraints and recommendation

- For env, startup, network/TLS, proxy, or auth changes, verify deployment assumptions in source or docs. Ask one batch of questions only for missing facts that could change the recommendation.
- Prefer the smallest fix that preserves current contracts. For production, data, security, or public API changes, describe blast radius, focused verification, and rollback. Label workarounds and say if the cause remains unknown.
- Return the evidence, recommendation, and next check or decision. Report what was run and what remains unverified. Do not edit or take irreversible action under this command.

Problem or decision: $ARGUMENTS
