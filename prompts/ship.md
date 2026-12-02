---
description: "Ship — commit and push from session context; report exact blockers"
---

Ship the reviewed work: commit and push, not just draft a message. Use the session summary or conversation to identify exact paths and write the message. Do not use `git diff` to rediscover scope or re-read `git status`, `git log`, hooks, or config unless a required check or blocker needs it. If scope is unclear or a change has not been shown to the user, report which paths are blocked instead of staging them.

Format: `type(scope): imperative summary`, then a multi-line list of `-` bullets, one per change. No `#` character anywhere; each line is at most 100 characters.

Run required checks that haven't already passed for the current changes. For standalone checks, use `node "$HOME/.pi/agent/scripts/run-check.mjs" <command> [args...]` for a short result and a failure-log path. If they pass, proceed without asking for approval: `git add <exact paths> && git commit -m "<subject>" -m "<multiline body>" && GIT_TERMINAL_PROMPT=0 git push`. Insert any required staged check between `git add` and `git commit`. Report `<short-sha> <subject> → pushed to <branch>` only after push succeeds.

If the commit-message check rejects the message, correct it and retry. For any other blocker, stop and report the exact failed command or check, its error (redact secrets), the root cause if known, and whether a commit was created or pushed. Let the user decide what to do; don't substitute a draft message or silently skip a check.

Use `git commit --no-verify` only on explicit user instruction for this commit and only if applicable rules allow it. It skips Git commit hooks, not independent checks or harness gates. Report the skipped hooks.

Additional instructions: $ARGUMENTS
