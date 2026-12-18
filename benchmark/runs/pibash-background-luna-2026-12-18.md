# Background shell behavior, 2026-12-18

Two live Pi runs used GPT-6 Luna at low effort with the existing provider.
Both completed and returned the correct simulated build and working directory.
The commands made no file changes.

| Prompt | Behavior | Wall time |
| --- | --- | ---: |
| Four-second build with a directory check | One shell call grouped the work and waited | 8.37 s |
| Twelve-second build requiring a separate shell check | Started with waitMs=1000, ran pwd, then collected the job with status | 16.15 s |

These are behavior probes with different prompts and durations. They do not
measure a speedup or compare Freehand. The first call selected a 10000 ms
wait; the second selected a 1000 ms wait. No additional project instructions
were needed to discover the tool options.

After the probes, bounded progress previews and immediate first-chunk
streaming were added. The Rust change requires rebuilding and installing the
wrapper binary to affect the default `bin/pibash`; the installed binary was
left unchanged. The release build and focused tests use the local build.
