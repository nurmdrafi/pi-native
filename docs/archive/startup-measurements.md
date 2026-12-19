> Historical snapshot. This records an earlier profile and is not current verification.

# Zero init on the hot path

Freehand registers Superbash at startup but launches its Rust worker only
when the tool is first called. Later calls reuse that worker while it is
alive. The shell command itself still starts a child process. Superbash does
not silently replay a command after a lost worker reply.

See the [current profile](../freehand-experiment.md#what-loads), the
[worker lifecycle](../native-tools.md#daemon-protocol-and-lifecycle), and the
[recent Superbash timing check](../../benchmark/runs/superbash-local-check-2026-12-18.md).
The measurements below are historical and cover retired tools, not current
Freehand startup or shell latency.

## What the hot path costs

The init tax the ladder amortizes is measurable on this host: a bare `--version` spawn — process start plus Rust init of a no-op call — has a p50 of **3.804 ms** (p95 5.140 ms; [benchmark/runs/piread-microbench-2026-10-27.md](../../benchmark/runs/piread-microbench-2026-10-27.md) line 21). Every per-call-spawn design pays that on every invocation; the daemon pays it once.

Measured dispatch latency, `piread` vs the in-process built-in oracle, seven corpora ([benchmark/runs/piread-microbench-2026-10-27.md](../../benchmark/runs/piread-microbench-2026-10-27.md) lines 11–17):

| corpus | built-in p50 (ms) | daemon p50 (ms) | Δ p50 (ms) | one-shot p50 (ms) |
| --- | ---: | ---: | ---: | ---: |
| one-line | 0.302 | 0.086 | −0.216 | 3.823 |
| crlf | 0.296 | 0.070 | −0.227 | 3.640 |
| unicode | 0.323 | 0.074 | −0.250 | 3.534 |
| long-lines | 0.292 | 0.098 | −0.193 | 3.755 |
| lines2500 | 0.782 | 0.389 | −0.393 | 4.369 |
| bytes60k | 0.515 | 0.449 | −0.065 | 4.417 |
| head60k | 0.431 | 0.167 | −0.264 | 4.027 |

The daemon leads the in-process built-in on every corpus (−0.065 to −0.393 ms p50) while the one-shot rung sits at 3.5–4.4 ms — the spawn floor, paid per call. Writes show the same split at 4 KB: daemon p50 **0.136 ms** vs built-in **0.283 ms** (2.081x) vs one-shot **6.262 ms** ([benchmark/piwrite/results/summary-2026-11-05-rawframe3.md](../../benchmark/piwrite/results/summary-2026-11-05-rawframe3.md) lines 14–16, verdict line 18). That ~6 ms one-shot figure is init cost, not work. Payload size is a separate axis — at 1 MB the serve arm trails the built-in (0.214x, line 28 of the same file) — the ladder optimizes dispatch latency, not bulk throughput. The persistent process is cheap to keep: daemon peak RSS is ~2 MB after a 200-read soak ([benchmark/runs/piread-microbench-2026-10-27.md](../../benchmark/runs/piread-microbench-2026-10-27.md) line 25).
