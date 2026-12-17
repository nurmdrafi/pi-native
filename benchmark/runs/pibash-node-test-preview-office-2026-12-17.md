# Keep a failure visible in noisy Node test output

Offline A/B on the Office Mac: actual Node TAP reporter, 140 passing tests
surrounding one failing assertion. Compared the previously installed and
locally rebuilt native `pibash` binaries with no model calls.

| Preview | Bytes | Failure name | Assertion message | Exit |
| --- | ---: | --- | --- | ---: |
| Before: head–tail | 697 | missing | missing | 1 |
| After: error priority | 1,253 | visible | visible | 1 |

The preview grew to include the diagnostic but stayed below 2 KiB. Both arms
kept the same full saved output after normalizing Node's timing fields.
This is a diagnostic quality check, not a claim of lower tokens or latency.

Reproduce: `node benchmark/pibash-node-test-preview.mjs BEFORE AFTER`
with explicit trusted paths to the baseline and candidate binaries. Node
options are not used to guess arbitrary script intents: the recognition is
for `--test` immediately after the executable.
