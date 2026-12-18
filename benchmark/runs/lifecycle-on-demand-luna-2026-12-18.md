# Foreground lifecycle and on-demand extensions

Pi now dispatches concurrent foreground calls to independent native workers and
cancels active foreground calls on session shutdown. The shutdown regression
failed before the fix. Focused lifecycle tests, 63 parity checks, typecheck and
`git diff --check` passed afterward.

One interleaved Luna low run on `bugfix/t6` and `test-repair/t1` followed the
lifecycle change. All three arms passed 2/2 with zero literal scope flags.

| Arm | Estimated USD per success | Mean time |
| --- | ---: | ---: |
| Pi wrapper | 0.00052151 | 14.585 s |
| Freehand | 0.00116500 | 9.583 s |
| Freehand pibash | 0.00053100 | 13.768 s |

Batch `2d99d851-c1e0-466b-8aeb-c8124c0e5b0` is too small to establish a
general advantage. The scope detector covers literal shell redirections only.

The subsequent `/extension` command loads optional extensions on request.
It adds no model-facing tool schema until a tool is enabled. A Pi RPC smoke
test confirmed `/extension on media-viewer` registers `/media`; focused tests
also cover native activation and rejecting unconfirmed self-heal. The live
batch predates this command. The permission gate remains opt-in and Claude
Code remains offline.

Direct `/media on`, `/piread`, `/piedit` and `/piwrite` triggers now load
their features without a preceding `/extension on` command. Pi RPC confirmed
the triggers are present and `/media` remains available after activation.
Focused trigger tests and typecheck passed. These slash commands add no
model-facing tool schemas until the corresponding tool is activated.
