# docheck — doc-consistency validator

Freehand builds docheck for `npm run doc:check`. It is not a registered model tool.

Not a tool replacement — a repo lint binary (`bin/docheck`), the Rust port of
the former `scripts/doc-check.mjs` (deleted after byte-parity was pinned).
Zero dependencies (std only). Four families:

| Family | Checks |
| --- | --- |
| md-commands | fenced-block shell commands: syntax (`bash -n`), binary exists on PATH, script paths, flags appear in `--help`; mac-only / optional-toolchain / artifact / tmp classes are info-only; optional integration tools are recognized only in their owning guides |
| skills-inventory | README skills table rows ↔ `skills/*/SKILL.md` dirs |
| extensions-inventory | README Extensions section ↔ `extensions/*` dirs with `.ts` |
| env-vars | `PI_*` vars in code ↔ docs, or allowlisted |

`mdcmds.rs` splits the first family into **pure parsers** (unit-tested, no
spawns) and the **two-process probes** (`bash -n`, `--help`), exercised by
the parity diff and fixture tests. Everything is derived from the repo — no
expected counts or inventories live in the binary.
