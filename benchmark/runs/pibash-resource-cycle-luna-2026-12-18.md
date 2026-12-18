# Pi-bash resource and cycle audit

Luna low-effort live probes expanded /critical-thinking and
/skill:systematic-debugging. Each made three pibash calls, completed and
left the fixture unchanged. The prompt probe used 6,759 input and 389 output
tokens. The skill probe used 12,696 input and 338 output tokens.
The skill has disable-model-invocation enabled, so it requires explicit use.

## Timed coding cycles

The trace runner captured commands, tool start/end delivery times, model
usage, errors and independent grading in private scratch timeline.json files.
These timings include event delivery overhead.

| Task | Time | Input/output tokens | Tool calls | Tool time | Fixture grade |
| --- | ---: | ---: | ---: | ---: | --- |
| bugfix/t4 | 45.33 s | 7,121 / 380 | 4 | 217 ms | Pass |
| feature/t3 | 20.08 s | 6,755 / 697 | 3 | 287 ms | Pass |

The first task included a literal write to /tmp/noop outside the fixture.
The original file-scope grader missed it. The new literal-redirection check
flags it and /tmp/nope from an earlier trace. It cannot detect arbitrary
script, variable, symlink or subprocess writes. No external file was cleaned
up because its previous contents were unknown.

An earlier feature trace masked a Python traceback with later successful
commands. The wrapper now annotates that output while preserving exit status.
The local regression test passed. This is advisory and cannot detect every
masked failure.

## Compatibility

Pi expands prompt templates and explicitly invoked skills before the model
uses pibash. Project context and referenced files are available through Pi's
resource loader and shell. Skill scripts still require their local runtimes.
Browser access needs the browser extension and a usable browser connection.
Image viewing requires loading the media-viewer extension and /media on.
External services require their own configured tools and authorization.
Pibash alone cannot guarantee GUI, remote service, or every task capability.

## Reminder experiment

The second three-task post-edit reminder pilot passed 3/3 in both arms.
Estimated cost was USD 0.00149724 with the reminder and USD 0.00197353
without it. All tasks included test commands in both arms. The baseline had six shell
calls containing test commands and the reminder had four. Combined with the earlier
pilot, the reminder remains experimental because the samples are small.
