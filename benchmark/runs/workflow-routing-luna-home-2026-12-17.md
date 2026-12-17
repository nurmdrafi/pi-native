# GPT Luna workflow-routing A/B, Home Mac

Compared raw Git status against catalog-based selection of the existing review-summary recipe. Both arms saw the same two synthetic Git tasks and were graded on the same four exact counts (total paths, staged, unstaged and untracked), with no project changes. The small fixture had 26 changed paths and the large fixture had 253. The small case ran baseline first; the large case ran workflow first. Each case/arm used a fresh model context.

Model: GPT Luna (gpt-6-luna), medium reasoning, up to three requests per case/arm, no automatic retries. The only model-facing tool was a constrained fixture dispatcher. The workflow arm called the real local catalog and review summary; the baseline read raw Git status. Neither exposed real repo data, arbitrary shell execution, or private session logs. This isolates the routing pattern; it is not a full Pi system-prompt comparison.

| Fixture | Baseline tokens | Catalog + workflow tokens | Difference | Correct |
| --- | ---: | ---: | ---: | --- |
| Small | 829 | 1,216 | +387 (+46.7%) | Both |
| Large | 2,647 | 1,216 | −1,431 (−54.1%) | Both |
| Combined | 3,476 | 2,432 | −1,044 (−30.0%) | 4/4 runs |

Usage is provider-reported total tokens, not a billing estimate. Cache read/write was zero. Baseline made two requests per case; workflow made three because the model requested the catalog, then ran the review recipe. There were ten provider requests total. Both workflow runs selected the expected recipe. Separately verified that the installed native pibash executed the review workflow against an isolated fixture with networking denied.

## Decision

Keep the summary for large results. The extra discovery turn made the small case more expensive, so do not retrieve the catalog again when the current model already knows the exact recipe. Test that shortcut separately before claiming it saves tokens. The combined result is not a fleet estimate: it is one paired run at each of two sizes, with no inference on other tasks, models, or cache conditions.

## Reproduce

With separate approval for the live model run, invoke the benchmark with Node, the installed Pi package's dist/index.js and the --run-approved-luna flag. It emits counts, tool-output sizes, usage, answer grades and timings, not raw prompts, model output, paths or credentials.

To verify the direct and catalog recipes return identical counts without inference, run `node benchmark/cli-replay/workflow-routing-luna.mjs --dry-run`. The separately approved `--run-approved-luna-direct` mode compares catalog-first and direct-first on the same two fixtures.
