# Reuse the Pi usage and latency audits

The scripts use Python 3.9+ and the standard library. They read local Pi logs and run local fixtures only; they do not start model sessions or contact a provider.

From the repo root, set `END` to the exclusive end of the window in ISO 8601 with a UTC offset (for example `2026-12-02T17:00:43+06:00`), then run:

```sh
private=$(mktemp -d)
python3 scripts/pi-usage-audit/report.py --end "$END" --out "$private/usage"
python3 scripts/harness-latency-offline.py history --end "$END" > "$private/latency.json"
python3 scripts/harness-latency-offline.py fixtures --repeat 3 > "$private/fixtures.json"
```

The first two commands default to `~/.pi/agent/sessions`; pass `--sessions` to use a different session root. `report.py` summarizes seven days of usage, calls, and context, and writes `session-table.md`. Use `audit.py` directly to skip the optional report diagnostics. Outputs may contain working-directory and raw session-file references; keep them outside this repo and private. The usage auditor rejects output within this repo or the log tree.

For a rule rollout, rerun the usage audit with `--fresh-only` on both windows to compare sessions that started inside their respective windows. The default still reports all in-window activity. `weekly.jsonl` records the active fresh and nonfresh file counts (absent counters mean zero). The filter uses header time as a proxy for loaded instructions; it does not verify which instructions were actually used.

Historical latency comes from recorded event durations. Fixture timings only cover local operations; neither establishes model adherence or end-to-end task latency.
