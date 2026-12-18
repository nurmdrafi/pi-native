# Six local profiles, 2026-12-18

Run with `node benchmark/offline-six.mjs`. The runner builds wrapper pibash
offline and points the shell extension and search replay at that build. Other
native tools use the existing installed binaries. The startup profile uses a
scripted local provider. No Freehand model calls or live quality comparisons
were performed.

| Profile | Result | Observation |
| --- | --- | --- |
| Startup | Pass | 4,200 rendered prompt and tool bytes |
| Visible output | Fail | Seven clipped shell cases grew 28 bytes from the omission warning; the strict historical guard remains unchanged |
| Edit recovery | Pass | 12 repetitions per case and arm verified final file bytes |
| Search | Pass | Scoped search used one call and 33 bytes versus two calls and 1,458 bytes for broad search plus paging |
| Read | Pass | Known window used 292 bytes versus 4,650 for the full fixture |
| Patch | Pass | Early preview used 4,174 bytes versus 80,121 for the full patch; late evidence required a full follow-up |

The omission warning was shortened from 46 to 28 bytes while retaining the
warning and saved-output receipt. These are synthetic measurements and do not
establish a live harness advantage. Typechecking and focused pibash tests passed.
The full npm suite reported 931 passes, 42 failures and two skips in the
sandbox. Many failures were permission errors for local sockets, process
groups or paths outside the workspace. A separate pidx registration assertion
also failed against the lazy registration implementation.
