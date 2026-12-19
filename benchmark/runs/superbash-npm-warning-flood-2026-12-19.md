# Freehand Pi: npm warning flood before a compiler error

Local Freehand Superbash probe, December 19. A real Node wrapper ran the
installed TypeScript compiler on a one-line type mismatch. It put 3,000
synthetic `npm WARN deprecated` lines on either side of the compiler's
own stdout. Each binary ran the same fixture three times, alternating arms.
The candidate recognizes the bounded npm warning prefix in the existing
warning-priority logic; it does not change command execution or strip the
raw log.

| Fixture | Installed diagnostic visible | Candidate diagnostic visible | Preview bytes, installed → candidate |
| --- | ---: | ---: | ---: |
| npm warning flood | 0/3 | 3/3 | 1,961 → 1,976 |
| Plain warning control | 3/3 | 3/3 | 2,018 → 2,018 |

Both arms returned the same nonzero wrapper exit and preserved the recovery
pointer. The npm-flood raw output was 330,080 bytes and was matched by hash.
The candidate passed 166 tests (one existing ignored test). This shows a
diagnostic became visible within the existing preview budget. It does not
show that a live model avoids opening the log, uses fewer tokens, or finishes
more often.

The candidate was prepared separately. The default source and installed
binary were not changed. Promote only if a controlled live run confirms a
meaningful benefit without losing other diagnostics.
