# Final GPT Luna A/B: changed-line search vs Git

December 17, 2026, Home Mac. Runner and candidate at `bab84d9`. Three synthetic tasks, each run once per arm, alternating order; GPT Luna medium. Both arms had the same full patch and native Git search. Only the candidate arm could also ask for a compact list of changed matching lines and line numbers. Grading required exact answers and verified evidence.

| Task | Ordinary Git tokens | Candidate available tokens | Pass |
| --- | ---: | ---: | --- |
| One exact match | 3,009 | 3,135 | Both |
| Multiple matches | 3,271 | 3,409 | Both |
| No changed match | 3,168 | 3,282 | Both |
| Total | 9,448 | 9,826 | 3/3 each |

Every candidate-arm task called the new script **in addition to** the two ordinary tools. Tool calls increased from 6 to 9, and provider tokens increased by 378 (+4.0%). Both arms used six provider requests and no cached tokens. The fixtures were unchanged. The dry-run output reduction did not translate into less model work.

**Decision:** Drop the experimental changed-line search and paged hunk index rather than spend more time tuning this path. Keep the existing focused patch, ordinary Git tools, and independent reusable scripts. The experimental code and runners are recoverable from Git history for reproducibility; they are no longer in the active harness.
