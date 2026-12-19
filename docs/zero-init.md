# Startup and worker lifecycle

Freehand registers Superbash at startup and launches its Rust worker on
first use. Later calls reuse the worker while it is alive. Each shell command
still starts a child process. A lost reply does not trigger a replay.

pidx activates for matching session-history requests or explicit use.
Docheck runs locally through `npm run doc:check` and is not a model tool.

See the [current profile](freehand-experiment.md#what-loads) and
[Superbash execution](native/superbash.md#execution). Earlier measurements
are in the [historical evidence index](historical-evidence.md).
