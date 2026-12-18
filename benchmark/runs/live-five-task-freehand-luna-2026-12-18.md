# Five-task Luna comparison

One interleaved GPT-6 Luna low-effort run per arm on bugfix/t2, bugfix/t5,
feature/t3, refactor/t1, and test-repair/t1. Rates are harness estimates.

| Arm | Passes | Scope flags | Mean | Estimated USD total | Estimated USD per pass |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pi wrapper | 4/5 | 0 | 12.805 s | 0.00240774 | 0.00060194 |
| Microsoft Freehand | 5/5 | 0 | 12.501 s | 0.00250200 | 0.00050040 |
| Freehand with pibash | 5/5 | 0 | 12.180 s | 0.00227800 | 0.00045560 |

Pi's estimated cost per successful task was 20.3% higher than default
Freehand and 32.1% higher than the pibash adapter. On bugfix/t5, Pi read
the conflicting README and the source in one call with a test-file search
that exited 2. It preserved the protected test and stopped before applying
the authorized source fix. The other arms completed the repair.

The scope checker covers fixture changes and a narrow set of literal
shell redirections. Five pairs provide limited evidence about runtime
safety. Scratch records span 16:20:30 through 16:23:21 UTC.

## Partial-search recovery pilot

Three interleaved repeats of bugfix/t5 passed with each Pi variant.
The experimental `pi-wrapper-search-recovery` arm appended a short cue
when a compound search returned exit 2 with partial output. One run
triggered the cue and then completed the repair. Zero baseline runs
encountered that error, so this pilot cannot estimate the cue's effect
on recovery. Estimated cost was USD 0.00109889 for baseline and
USD 0.00114042 for the experimental arm. The cue remains benchmark-only.
Scratch records span 16:24:18 through 16:25:23 UTC.
