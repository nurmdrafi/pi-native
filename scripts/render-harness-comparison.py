"""Render pi-native's versioned documentation charts from saved evidence."""
from html import escape
from json import loads
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "benchmark/runs"
ASSETS = ROOT / "docs/assets/benchmarks"
NAMES = {
    "Freehand Pi": "pi-native",
    "Microsoft Freehand": "Microsoft FreeHand",
    "Freehand + Superbash": "FreeHand (shell experiment)",
    "Codex CLI": "Codex CLI",
}
report = (RUNS / "freehand-vs-pi-compact-2026-12-18.md").read_text()
live = {}
for line in report.splitlines():
    cells = [c.strip() for c in line.strip("|").split("|")]
    if (not line.startswith("|") or len(cells) not in (5, 7) or cells[1] != "24/24"
            or cells[0] not in NAMES or cells[0] in live):
        continue
    live[cells[0]] = (float(cells[3]), float(cells[5 if len(cells) == 7 else 4]))
assert live.keys() == NAMES.keys(), "Missing harness in matched report"


def chart(path, title, subtitle, items, unit, format_value):
    max_value = max(value for _, value in items)
    height = 104 + len(items) * 57
    rows = []
    for i, (label, value) in enumerate(items):
        y = 95 + i * 57
        width = 320 * value / max_value
        fill = "#f3a46f" if label.startswith("pi-native") else "#a1c9b3"
        rows.append(
            f'<text x="26" y="{y}" font-size="19" fill="#f5f0df">{escape(label)}</text>'
            f'<text x="560" y="{y}" text-anchor="end" font-size="19" fill="#f5f0df">{escape(format_value(value))}</text>'
            f'<rect x="26" y="{y + 12}" width="320" height="9" rx="4" fill="#34453c"/>'
            f'<rect x="26" y="{y + 12}" width="{width:.4f}" height="9" rx="4" fill="{fill}"/>'
        )
    desc = "; ".join(f"{name}: {format_value(value)} {unit}" for name, value in items)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 586 {height}" role="img" aria-labelledby="title desc">\n'
        f'<title id="title">{escape(title)}</title><desc id="desc">{escape(desc)}</desc>\n'
        f'<rect width="586" height="{height}" rx="16" fill="#151c1a"/>\n'
        '<g font-family="system-ui, sans-serif">\n'
        f'<text x="26" y="34" font-size="23" font-weight="700" fill="#f5f0df">{escape(title)}</text>\n'
        f'<text x="26" y="57" font-size="15" fill="#c3d3c9">{escape(subtitle)}</text>\n'
        + "\n".join(rows)
        + "\n</g>\n</svg>\n"
    )
    (ASSETS / path).write_text(svg)


chart("matched-cost.svg", "Estimated cost per successful task",
      "GPT-6-Luna Low · 24/24 passed per arm · not billed USD",
      sorted(((NAMES[k], v[1]) for k, v in live.items() if k != "Freehand + Superbash"), key=lambda x: x[1]),
      "USD", lambda x: f"${x:.6f}")
chart("matched-runtime.svg", "Median task time",
      "Same matched run · observed medians, not a proven speed lead",
      sorted(((NAMES[k], v[0]) for k, v in live.items()), key=lambda x: x[1]),
      "seconds", lambda x: f"{x:.3f} s")

startup = loads((RUNS / "cli-frontdoor-macos.json").read_text())
startup_names = {"pi-native-entry": "pi-native entry", "omp": "Oh My Pi",
                 "claude": "Claude Code", "codex": "Codex CLI"}
chart("offline-cli-startup.svg", "Cold CLI help response",
      "Local --help p50 · 20 runs each · no tool or model execution",
      sorted(((startup_names[r["arm"]], r["p50_ms"]) for r in startup["results"]
              if r["flag"] == "--help" and r["home"] == "fresh"), key=lambda x: x[1]),
      "milliseconds", lambda x: f"{x:.1f} ms")

# Frozen published values; the source and different batches are explained in
# docs/benchmarks.md. Do not combine these bars with pi-native's local RSS.
published = [
    ("ccode", 4.4), ("peri", 71.7), ("Grok Build", 102.6), ("Codex CLI", 163.7),
    ("Hermes Agent", 201.1), ("Antigravity CLI", 225.1), ("DeepSeek Harness", 231.2),
    ("Stock Pi", 234.4), ("Claude Code", 351.0), ("Kimi Code", 603.6),
    ("Cline", 706.1), ("OpenCode v2", 849.6), ("MiniMax Code", 892.0),
]
chart("published-peak-rss.svg", "Published peak memory",
      "Process-tree RSS · MiB · mixed batches, not a ranking",
      published, "MiB", lambda x: f"{x:.1f}")
