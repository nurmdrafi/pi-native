---
name: git-backport
description: "Selectively cherry-pick or backport commits between diverged branches. Use for today's changes, release backports, dependency-security fixes across branch versions, or cherry-pick conflicts. Preserve target behavior and toolchain; not a full merge or push."
disable-model-invocation: true
---

# Selective Git backport

1. Freeze the source ref, target ref and requested date/range (user timezone). Inspect branch status, staged/unstaged changes and ongoing Git operations before touching anything. Handle existing changes separately; never reset someone else's work.
2. List candidate commits in dependency order, including their actual changed files and parent diffs. Use patch-equivalence checks to exclude commits already applied. Read the target and source manifests/lockfile metadata and build/test config at their respective refs, not from the current node_modules.
3. Classify each candidate: compatible patch, intent-only adaptation, already present, dependency requiring a separate upgrade, or blocked. Forecast overlap with target changes. Show the plan before integrating if any adaptation changes scope or needs approval.
4. For a compatible patch, cherry-pick one commit at a time in the authorized target. Preserve both sides' business intent on conflicts. Compare the result with the source patch and target baseline. Do not choose an entire side merely to resolve a conflict. If unresolved, stop; abort only the operation you own.
5. For a dependency/security fix with differing target framework, package manager, peer graph or lockfile, port the intended advisory remediation against the target's dependency tree. Do not copy the source lockfile, framework upgrade, version bump or changelog wholesale. Use the security-audit skill's dependency verification ladder. A major upgrade needs its own approval.
6. Validate the resulting changes against the target's manifest and installed resolution; after dependency churn prefer the authorized clean lockfile install over repeated partial reinstalls. Verify scoped tests, target build/typecheck and a relevant local smoke request. Report unrelated pre-existing failures and residual advisories separately.
7. Record source SHA -> resulting target SHA (or reason skipped), files adapted, checks and remaining risks. Keep commits independently reviewable. No push or release without separate authorization.

## Read-only preflight example

For a compact first pass in a JavaScript repository, run the bundled helper with verified branch refs: `node "$HOME/.pi/agent/skills/git-backport/scripts/preflight.mjs" TARGET SOURCE`. It reports root package versions and lockfile names, worktree/operation state, and up to 10 source-only non-merge patch candidates with path-overlap hints, without changing either branch. Review the actual requested range and relevant hunks next; a path overlap is not a conflict simulation.

```sh
git status --short --branch
git log --reverse --format='%h %s' TARGET..SOURCE
git cherry -v TARGET SOURCE
git show TARGET:package.json
git show SOURCE:package.json
git show --stat COMMIT
git diff COMMIT^ COMMIT -- package.json package-lock.json
```

Replace placeholders with verified refs; use the repository's actual manifest and lockfile paths. If a commit mixes feature changes with version metadata, assess each hunk against the target's contract before deciding which intent to port. Never treat a clean merge as proof of build or behavior compatibility.
