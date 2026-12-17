# Shell output adoption baseline · Office Mac · 2026-12-17

The aggregate audit read 32 fresh session files from 11:46:51 through
14:51:30 Dhaka time. It combines bash and pibash. Large means at least
1,500 UTF-8 bytes. It classifies by shell command shape, not task intent.

| Class | Calls | Large results | Visible bytes | Exact retries after an error |
| --- | ---: | ---: | ---: | ---: |
| Search | 328 | 147 | 376,065 | 0 |
| Git diff/show | 118 | 48 | 126,843 | 0 |
| Build | 67 | 24 | 57,123 | 3 |
| Test | 38 | 6 | 24,983 | 2 |
| Other | 112 | 23 | 74,691 | 7 |

The same window contained seven simple path-scoped Git patches and one
recognized matched-text search. This window mostly predates the guidance
changes and is not evidence of adoption. Rerun the same counters once fresh
sessions have used the new guidance:

    python3 -B scripts/pi-usage-audit/audit.py \
      --start "$START" --end "$END" --fresh-only --summary-json

A separate aggregate check of these fresh logs found six recognizable
edit-anchor failures, five ambiguous, with no identical retry in the same
user turn. Existing parity tests cover ambiguity, stale bounded rereads,
and atomic non-application. This sample does not warrant changing edit
recovery behavior.
