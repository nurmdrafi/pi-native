# Edit recovery for large atomic batches

Office Mac, installed `piedit` and `piread` through their registered
wrappers. Synthetic files with one rejected anchor late in an otherwise
valid batch, modeled on duplicate and stale anchor shapes. Twenty runs per
arm; order alternated. Reproduce with `node benchmark/edit-recovery/multi-anchor.mjs`.

| Failure shape | Recovery | Correct runs | Calls | Visible output bytes |
| --- | --- | ---: | ---: | ---: |
| 11 edits, intended duplicate is second | Read the candidate windows in order | 20/20 | 4 | 708 |
| 11 edits, intended duplicate is second | Search a known unique nearby marker | 20/20 | 3 | 1,180 |
| 13 edits, stale multiline anchor | Use the exact offset and limit in the error | 20/20 | 3 | 543 |
| 13 edits, stale multiline anchor | Search a known unique nearby marker | 20/20 | 3 | 1,206 |

Calls include the rejected edit and successful retry. The replay compares
every final byte and verifies that the first rejected batch made no changes.
The unique-marker arm starts with a marker known to the caller; it does not
measure how well an agent discovers one. Counts are output bytes, not input
tokens, quality, or live model results. Path length can affect output size.

Keep the stale-anchor offset and limit as the default when available. For
ambiguity, use the intended candidate window if identifiable; a literal
lookup trades more context for one fewer call on this fixture. No edit-engine
or permission change is needed based on this result.
