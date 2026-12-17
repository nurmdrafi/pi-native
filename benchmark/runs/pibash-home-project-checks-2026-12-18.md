# Installed pibash: Home Mac project TypeScript checks

2026-12-18, macOS arm64, Node 26.15.0. Compared the actual pre-install
binary (SHA-256 prefix `6f1bc89c77e7`) to the installed replacement
(`8b8a712b1b0d`). No model calls or network access.

Each binary ran each repository's local compiler with
`--noEmit --incremental false --pretty false`. Measured process wall time
including shell startup and the compiler. One warm-up per arm, five
alternating AB/BA pairs per project. Checkout files were not modified.

| Project | Previous median | Installed median | Exit (both arms) |
| --- | ---: | ---: | ---: |
| pi-native | 434 ms | 437 ms | 1 |
| Portfolio | 909 ms | 904 ms | 0 |

The differences were under 1% and do not establish a speed change.
Raw output matched across every measured run. The pi-native compiler
reported five diagnostic locations. Both previews included the first
location; the old preview showed two locations (2,007 bytes), and the
installed preview showed three (1,952 bytes). The portfolio check passed
with identical 11-byte shell output.

These runs measure local speed and output fidelity, not model tokens.
The earlier synthetic live A/B measured 1,582 versus 763 provider tokens.
That result does not establish savings for this real-project workload.

## SDK-link follow-up

The five pi-native errors came from a mixed local SDK installation:
the project resolved `pi-ai` from its development dependencies while
`pi-coding-agent` resolved the same package from the managed Pi release.
The timed invocation called the compiler directly, bypassing the SDK-link
step in `npm run typecheck`. Running that standard task relinked the
gitignored dependencies and passed without source edits.

Repeating the direct compiler benchmark after relinking returned exit 0
with identical output on all five pairs. Medians were 450 ms (old) and
445 ms (installed). This small difference is not a speed-win claim.
The earlier failure remains valid evidence about preview coverage for that
local setup error, not an unresolved repository type error. The live
GPT Luna comparison of those sanitized previews hit the usage limit and
did not return a matched result.
