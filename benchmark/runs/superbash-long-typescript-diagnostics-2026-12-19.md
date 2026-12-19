# Superbash: retain oversized TypeScript diagnostics

On the Home Mac, the installed Superbash preview could omit a complete
TypeScript diagnostic when a single line exceeded the display budget.
The recovery file still had it. The candidate keeps one marked prefix
(up to one quarter of the body budget, capped at 512 bytes) on a UTF-8
boundary. It places the excerpt in its original order alongside ordinary
errors. No change to command execution, exit status, raw output, startup
context, or installed binary; no external tools added.

## Real compiler, three pairs per case

Both binaries ran the same local TypeScript compiler using
`--noEmit --pretty false --noErrorTruncation`. The long error comes from
assigning an object with an unexpected property to a type with 350 string
properties. The mixed fixture adds a short type mismatch on either side.
The noisy fixture brackets the compiler with numbered output and forwards
its status.

| Fixture | Installed to candidate preview bytes | Result |
| --- | ---: | --- |
| Mixed errors, 10,678 raw bytes | 312 to 776 | TS2353 restored; both TS2322 lines retained |
| Numbered output, 11,612 raw bytes | 148 to 807 | TS2353 restored |
| Normal TS2322 | 79 to 79 | Identical |
| Successful compile | 11 to 11 | Identical |

The long diagnostic appeared in **0/6** installed-binary previews and
**6/6** candidate previews. Every recovery file matched raw output
byte-for-byte; every exit status matched. All previews fit below 40 lines and
2 KiB. The candidate intentionally sends more first-response text on the two
affected fixtures. No model was called, so this does not prove that the agent
uses fewer tokens or makes fewer recovery calls.

Regression checks: 166 Rust unit tests and one recovery integration test
passed (one existing benchmark ignored); candidate binary passed the shell
parity suite **63/63**.
