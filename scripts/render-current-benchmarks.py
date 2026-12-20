#!/usr/bin/env python3
"""Render the current matched benchmark charts from checked-in receipts."""
import argparse
import html
import json
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "benchmark/runs"
ASSETS = ROOT / "docs/assets"
THEME = json.loads((ASSETS / "benchmark-theme.json").read_text())
FONT = THEME["typography"]["fontFamily"]
PAINT = ("surface-1", "text-primary", "text-secondary", "blue", "gray", "bg-neutral")
NATIVE = "Pi Native"


def svg_chart(title, subtitle, panels, *, mobile):
    size, columns = (352, 1) if mobile else (768, 2)
    panel_width = (size - 32 - (columns - 1) * 22) / columns
    height_per_panel = 48 + max(len(rows) for _, rows, _ in panels) * 37
    height = 73 + ((len(panels) + columns - 1) // columns) * height_per_panel
    esc = html.escape

    def paints(mode):
        return "".join(f'.{role}{{fill:{THEME["colors"][role][mode]}}}' for role in PAINT)

    def text(x, y, value, size=13, role="text-primary", right=False, weight=400):
        align = ' text-anchor="end"' if right else ''
        return (f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}"'
                f'{align} class="{role}">{esc(value)}</text>')

    summary = " ".join(label + ": " + ", ".join(
        name + " " + fmt(value) for name, value in sorted(rows, key=lambda row: row[1]))
        + "." for label, rows, fmt in panels)
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {height}" role="img" aria-labelledby="title desc">',
        f'<title id="title">{esc(title)}</title>',
        f'<desc id="desc">{esc(subtitle + " Lower is better in each panel. " + summary)}</desc>',
        f'<style>{paints("light")}@media (prefers-color-scheme:dark){{{paints("dark")}}}.gray{{fill-opacity:.5}}</style>',
        f'<rect class="surface-1" width="{size}" height="{height}"/>',
        f'<g font-family="{esc(FONT, quote=True)}">',
        text(16, 29, title, 22, weight=500),
        text(16, 50, subtitle, 12, "text-secondary"),
    ]
    for i, (label, rows, fmt) in enumerate(panels):
        x = 16 + i % columns * (panel_width + 22)
        y = 81 + i // columns * height_per_panel
        parts.append(text(x, y, label, 18, weight=500))
        high = max(value for _, value in rows)
        for j, (name, value) in enumerate(sorted(rows, key=lambda row: row[1])):
            row_y = y + 21 + j * 37
            parts += [
                text(x, row_y, name),
                text(x + panel_width, row_y, fmt(value), right=True),
                f'<rect x="{x}" y="{row_y + 6}" width="{panel_width}" height="8" rx="3" class="bg-neutral"/>',
                f'<rect x="{x}" y="{row_y + 6}" width="{panel_width * value / high:.2f}" height="8" rx="3"'
                f' class="{"blue" if name == NATIVE else "gray"}" data-series="{esc(name, quote=True)}"/>',
            ]
    return "\n".join(parts + ["</g>", "</svg>", ""])


def charts():
    live = json.loads((RUNS / "pi-native-codex-luna-medium-expanded-2026-12-20.json").read_text())
    total = live["totals"]
    live_arms = ((NATIVE, "pi-native"), ("Codex app-server", "codex-app-server"))
    cases = live["fixtures"]
    assert live["effort"] == "medium" and all(total[key]["passed"] == cases for _, key in live_arms)

    def live_metric(name, key, fmt):
        return name, [(label, total[arm][key]) for label, arm in live_arms], fmt

    yield "matched-luna-medium", "Matched live coding", f"GPT-6-Luna Medium · both passed {cases}/{cases}", [
        live_metric("Total tokens", "total", lambda n: f"{n:,}"),
        live_metric("Uncached input tokens", "uncached_input", lambda n: f"{n:,}"),
        live_metric("Output tokens", "output", lambda n: f"{n:,}"),
        live_metric("Median task time", "median_ms", lambda n: f"{n / 1000:.2f} s"),
    ]
    replay = json.loads((RUNS / "pi-native-harness-upstream-baseline-2026-12-20.json").read_text())
    replay_arms = ((NATIVE, "native"), ("Stock Pi", "stock"), ("Codex CLI", "codex"))
    runs = replay["trials"]
    assert all(len(runs[arm]) == 5 and all(row["verified_results"] == 100 for row in runs[arm])
               for _, arm in replay_arms)

    def replay_metric(name, key, fmt):
        return name, [(label, median(row[key] for row in runs[arm])) for label, arm in replay_arms], fmt

    yield "matched-resource-replay", "Matched local resource replay", "Office Mac · offline · 5 × 100 turns per harness", [
        replay_metric("Median wall time", "elapsed_s", lambda n: f"{n:.3f} s"),
        replay_metric("Whole-run score", "cu", lambda n: f"{n:.4f} CU"),
        replay_metric("Peak CPU", "peak_cpu_pct", lambda n: f"{n:.2f}%"),
        replay_metric("Peak RSS", "peak_rss_mib", lambda n: f"{n:.2f} MiB"),
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check generated SVGs without writing")
    args = parser.parse_args()
    stale = []
    for name, title, subtitle, panels in charts():
        for mobile in (False, True):
            path = ASSETS / "benchmarks" / (name + ("-mobile" if mobile else "") + ".svg")
            expected = svg_chart(title, subtitle, panels, mobile=mobile)
            if path.exists() and path.read_text() == expected:
                continue
            if args.check:
                stale.append(str(path.relative_to(ROOT)))
            else:
                path.write_text(expected)
    if stale:
        parser.exit(1, "Stale benchmark charts: " + ", ".join(stale) + "\n")


if __name__ == "__main__":
    main()
