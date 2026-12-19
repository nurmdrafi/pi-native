"""Render pi-native's versioned documentation charts from saved evidence."""
from html import escape
from json import loads
from pathlib import Path
from textwrap import wrap

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "benchmark/runs"
ASSETS = ROOT / "docs/assets/benchmarks"
NAMES = {
    "Freehand Pi": "Pi Native",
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


# Palette and row proportions follow the supplied dark reference.
REFERENCE_BG = "#191919"
REFERENCE_PRIMARY = "#eeeeee"
REFERENCE_SECONDARY = "#a3a3a3"
REFERENCE_BLUE = "#257de0"
REFERENCE_PEER = "#505050"
REFERENCE_BORDER = "#303030"

# Shared documentation tokens, also embedded in the HTML export.
THEME = loads((ASSETS.parent / "benchmark-theme.json").read_text())
TYPO = THEME["typography"]
FONT = TYPO["fontFamily"]
REFERENCE_THEME = {k:(v["light"],v["dark"]) for k,v in THEME["colors"].items()}

def css_tokens(mode, selector):
    roles = "".join(f"--{k}:{v[mode]};" for k,v in THEME["colors"].items())
    return f"{selector}{{{roles}--peer-opacity:{THEME['series']['peerOpacity']};}}"

(ASSETS.parent / "benchmark-theme.css").write_text(
    "/* Generated from benchmark-theme.json. */\n"
    + css_tokens("light", ":root")
    + "@media (prefers-color-scheme: dark){" + css_tokens("dark", ":root") + "}\n")

def apply_reference_theme(svg):
    from re import sub
    fills={
        "#191919":"surface-1", "#151c1a":"surface-1", "#eeeeee":"text-primary", "#f5f0df":"text-primary",
        "#a3a3a3":"text-secondary", "#c3d3c9":"text-secondary", "#505050":"gray", "#34453c":"bg-neutral",
        "#257de0":"blue", "#1b2835":"bg-accent", "#202b38":"bg-accent",
        "#68b0ff":"text-accent", "#d2e8ff":"text-accent", "#252525":"bg-neutral",
    }
    strokes={"#303030":"border"}
    def role(m):
        prop, color = m.groups()
        key=(fills if prop=="fill" else strokes).get(color.lower())
        return f'data-{prop}="{key}"' if key else m.group(0)
    svg=sub(r'(fill|stroke)="(#[0-9a-fA-F]{6})"',role,svg)
    def css(which):
        variables="".join(f"--{k}:{v[which]};" for k,v in REFERENCE_THEME.items())
        rules=[f'[data-{prop}="{key}"]{{{prop}:{REFERENCE_THEME[key][which]};}}'
               for prop,mapping in (("fill",fills),("stroke",strokes)) for key in sorted(set(mapping.values()))]
        return f"svg{{{variables}}}"+"".join(rules)
    style=("<style>"+css(0)+f'[data-fill="gray"]{{fill-opacity:{THEME["series"]["peerOpacity"]};}}'
           +"@media (prefers-color-scheme: dark){"+css(1)+"}"
           +".theme-dark{"+ "".join(f"--{k}:{v[1]};" for k,v in REFERENCE_THEME.items())+"}"
           +"</style>")
    first=svg.index(">")+1
    return svg[:first]+style+svg[first:]


def compact_guide_chart(path, title, subtitle, items, unit, format_value):
    """Readable guide charts: full labels and a separate bar line at phone widths."""
    max_value=max(v for _,v in items)
    rows=[]
    title_lines=wrap(title,25,break_long_words=False)
    notes=wrap(subtitle,42,break_long_words=False)
    y=27
    for line in title_lines:
        rows.append(f'<text x="16" y="{y}" font-size="22" font-weight="500">{escape(line)}</text>')
        y+=25
    for line in notes:
        rows.append(f'<text x="16" y="{y}" font-size="13" fill="#a3a3a3">{escape(line)}</text>')
        y+=18
    y+=11
    for label,value in items:
        color=REFERENCE_BLUE if label == "Pi Native" or label.startswith("pi-native") else REFERENCE_PEER
        rows.append(f'<text x="16" y="{y}" font-size="16">{escape(label)}</text>')
        rows.append(f'<text x="344" y="{y}" text-anchor="end" font-size="16">{escape(format_value(value))}</text>')
        rows.append(f'<rect x="16" y="{y+9}" width="328" height="8" rx="2" fill="#34453c"/>')
        rows.append(f'<rect x="16" y="{y+9}" width="{max(1,328*value/max_value):.3f}" height="8" rx="2" fill="{color}"/>')
        y+=37
    desc="; ".join(f"{name}: {format_value(value)} {unit}" for name,value in items)
    svg=(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 {y-8}" role="img" aria-labelledby="t d">'
         f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>'
         f'<rect width="360" height="{y-8}" fill="#191919"/><g font-family="{FONT}" fill="#eeeeee">'
         +"\n".join(rows)+"</g></svg>\n")
    target=path.removesuffix(".svg")+"-mobile.svg"
    (ASSETS/target).write_text(apply_reference_theme(svg))


def chart(path, title, subtitle, items, unit, format_value):
    max_value = max(value for _, value in items)
    height = 104 + len(items) * 57
    rows = []
    for i, (label, value) in enumerate(items):
        y = 95 + i * 57
        width = 320 * value / max_value
        fill = REFERENCE_BLUE if label == "Pi Native" or label.startswith("pi-native") else REFERENCE_PEER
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
        f'<g font-family="{FONT}">\n'
        f'<text x="26" y="34" font-size="{TYPO["titlePx"]}" font-weight="{TYPO["headingWeight"]}" fill="#f5f0df">{escape(title)}</text>\n'
        f'<text x="26" y="57" font-size="15" fill="#c3d3c9">{escape(subtitle)}</text>\n'
        + "\n".join(rows)
        + "\n</g>\n</svg>\n"
    )
    (ASSETS / path).write_text(apply_reference_theme(svg))
    compact_guide_chart(path, title, subtitle, items, unit, format_value)


chart("matched-cost.svg", "Estimated cost per successful task",
      "GPT-6-Luna Low · 24/24 passed per arm · not billed USD",
      sorted(((NAMES[k], v[1]) for k, v in live.items() if k != "Freehand + Superbash"), key=lambda x: x[1]),
      "USD", lambda x: f"${x:.6f}")
chart("matched-runtime.svg", "Median task time",
      "Same matched run · observed medians, not a proven speed lead",
      sorted(((NAMES[k], v[0]) for k, v in live.items() if k != "Freehand + Superbash"), key=lambda x: x[1]),
      "seconds", lambda x: f"{x:.3f} s")

# The matched README chart is sourced from the report, not the mixed-batch
# resource data. Missing Codex token totals are not charted as zero.
arms=("Freehand Pi", "Microsoft Freehand", "Codex CLI")
tokens={}
p95={}
for line in report.splitlines():
    cells=[c.strip() for c in line.strip("|").split("|")]
    if line.startswith("|") and len(cells)==7 and cells[0] in arms and cells[1]=="24/24":
        total, cached, output = map(int, cells[6].split("/"))
        tokens[cells[0]] = (total-cached, total, output)
        p95[cells[0]] = float(cells[4])
assert set(tokens)==set(arms[:2]), "Missing primary token accounting"

def matched_chart(width):
    mobile = width < 500
    margin = 16
    start = 148 if mobile else 146
    right = width - margin
    span = right - start - (86 if mobile else 102)
    pi, fh=arms[:2]
    cost_change=(1-live[pi][1]/live[fh][1])*100
    uncached_change=(1-tokens[pi][0]/tokens[fh][0])*100
    total_change=(tokens[pi][1]/tokens[fh][1]-1)*100
    output_change=(tokens[pi][2]/tokens[fh][2]-1)*100
    xml=[f'<g font-family="{FONT}" fill="{REFERENCE_PRIMARY}">']
    y=30

    def title(label, note, emphasis=False):
        nonlocal y
        xml.append(f'<text x="{margin}" y="{y}" font-size="18" font-weight="500">{escape(label)}</text>')
        # Give the annotation its own line at every width. Labels and notes
        # can otherwise collide when fonts or text sizes differ.
        y+=21
        badge_width=len(note)*6.4+20
        badge_x=margin
        bg,fg=("#1b2835","#68b0ff") if emphasis else ("#252525",REFERENCE_SECONDARY)
        xml.append(f'<rect x="{badge_x:.2f}" y="{y-14}" width="{badge_width:.2f}" height="21" rx="8" fill="{bg}"/>')
        xml.append(f'<text x="{badge_x+10:.2f}" y="{y+0.5:.1f}" font-size="12" fill="{fg}">{escape(note)}</text>')
        y+=29

    def subtitle(label):
        nonlocal y
        xml.append(f'<text x="{margin}" y="{y-1}" font-size="12" fill="{REFERENCE_SECONDARY}">{escape(label)}</text>')
        y+=22

    def rowset(keys, val, display):
        nonlocal y
        upper=max(val(k) for k in keys)
        for k in keys:
            local=k==pi
            color=REFERENCE_BLUE if local else REFERENCE_PEER
            fg=REFERENCE_PRIMARY if local else REFERENCE_SECONDARY
            weight=500 if local else 400
            xml.append(f'<text x="{margin}" y="{y}" font-size="13" fill="{fg}" font-weight="{weight}">{escape(NAMES[k])}</text>')
            xml.append(f'<rect x="{start}" y="{y-14}" width="{span*val(k)/upper:.2f}" height="20" rx="3" fill="{color}" data-harness="{escape(NAMES[k])}"/>')
            xml.append(f'<text x="{right}" y="{y}" text-anchor="end" font-size="13" fill="{fg}" font-weight="{weight}">{escape(display(val(k)))}</text>')
            y+=31

    title("Estimated cost / pass", f"{cost_change:.1f}% lower than FreeHand", True)
    rowset(arms, lambda k:live[k][1], lambda v:f"${v:.6f}")
    y+=7
    title("Median task time", "No clear speed lead vs FreeHand")
    rowset(arms, lambda k:live[k][0], lambda v:f"{v:.2f} s")
    y+=7
    title("p95 task time", "Codex CLI p95 not reported")
    rowset(arms[:2], lambda k:p95[k], lambda v:f"{v:.2f} s")
    y+=7
    title("Input tokens over 24 trials", f"{uncached_change:.1f}% fewer uncached", True)
    subtitle("Uncached input")
    rowset(arms[:2], lambda k:tokens[k][0], lambda v:f"{v:,}")
    subtitle(f"Total input, cached and uncached · Pi Native +{total_change:.1f}%")
    rowset(arms[:2], lambda k:tokens[k][1], lambda v:f"{v:,}")
    y+=7
    title("Output tokens", f"{output_change:.1f}% more than FreeHand")
    rowset(arms[:2], lambda k:tokens[k][2], lambda v:f"{v:,}")
    xml += [
        f'<line x1="{margin}" y1="{y-9}" x2="{right}" y2="{y-9}" stroke="{REFERENCE_BORDER}"/>',
        f'<text x="{margin}" y="{y+10}" font-size="12" fill="{REFERENCE_SECONDARY}">All three passed 24/24 · GPT-6-Luna Low.</text>',
        f'<text x="{margin}" y="{y+27}" font-size="12" fill="{REFERENCE_SECONDARY}">Costs are estimates; Codex cost is an upper bound.</text>',
        f'<text x="{margin}" y="{y+44}" font-size="12" fill="{REFERENCE_SECONDARY}">The matched report omits Codex CLI token totals.</text>',
        '</g></svg>',
    ]
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {y+58}" role="img" aria-labelledby="title desc">',
        '<title id="title">Matched live coding benchmark</title>',
        '<desc id="desc">Pi Native, Microsoft FreeHand and Codex CLI each passed 24 of 24. '
        'Pi Native had lower estimated cost and fewer uncached input tokens than FreeHand but more total input. '
        'The median times did not establish a speed lead. Codex CLI token totals were not reported in the saved comparison.</desc>',
        f'<rect width="{width}" height="{y+58}" fill="{REFERENCE_BG}"/>',
        *xml,
    ])+"\n"

(ASSETS / "harness-benchmark.svg").write_text(apply_reference_theme(matched_chart(768)))
(ASSETS / "harness-benchmark-mobile.svg").write_text(apply_reference_theme(matched_chart(360)))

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
      "Process-tree RSS (MiB) · mixed batches, not a ranking",
      published, "MiB", lambda x: f"{x:.1f}")

# Frozen source snapshot, retrieved 2026-12-19. Each metric has its own scale.
local_resource = loads((RUNS / "pi-native-resource-metrics-macos-2026-12-19.json").read_text())["median"]
resource = [
    ("ccode", .114, 99, 4.4), ("Pi", 1.271, 128.8, 234.4),
    ("Codex CLI", 1.383, 26, 163.7), ("peri", 2.102, 43.7, 71.7),
    ("Grok Build", 2.357, 63.8, 102.6), ("Claude Code", 2.828, 122.4, 351),
    ("DeepSeek", 3.101, 128, 231.2), ("Cline", 3.397, 138.4, 706.1),
    ("Kimi Code", 4.364, 176.8, 603.6), ("Antigravity", 4.593, 213, 225.1),
    ("OpenCode v2", 9.595, 105.2, 849.6), ("Hermes", 10.706, 131.8, 201.1),
    ("MiniMax", 31.995, 177.8, 892),
]

def resource_chart(width, mobile):
    height = 1270 if mobile else 860
    elements = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-labelledby="t d">',
        '<title id="t">Offline harness resource measurements</title>',
        '<desc id="d">All bars are sorted numerically from low to high in each panel. Teal marks the separate pi-native local replay. Different workloads and sampling prevent a head-to-head ranking.</desc>',
        f'<rect width="{width}" height="{height}" fill="#191919"/>',
        f'<g font-family="{FONT}" fill="#eeeeee">',
        '<text x="16" y="28" font-size="22" font-weight="500">Offline resource measurements</text>',
        '<text x="16" y="49" font-size="11" fill="#a3a3a3">Low to high · teal: separate pi-native local run</text>']
    local=(local_resource["sampled_raw_cu"],
           local_resource["sampled_peak_cpu_pct_one_core"],
           local_resource["peak_rss_mib"])

    def panel(x, y, w, title, subtitle, idx):
        elements.append(f'<line x1="{x}" y1="{y}" x2="{x+w}" y2="{y}" stroke="#303030"/>')
        elements.append(f'<text x="{x}" y="{y+19}" font-size="18" font-weight="500">{title}</text>')
        elements.append(f'<text x="{x}" y="{y+36}" font-size="10" fill="#a3a3a3">{subtitle}</text>')
        start=x+100; length=w-165
        rows=sorted([("pi-native", *local), *resource], key=lambda row: row[idx+1])
        ceiling=max(row[idx+1] for row in rows)
        color=REFERENCE_PEER
        for i,row in enumerate(rows):
            name, value = row[0], row[idx+1]
            yy=y+57+i*23
            label=f"{value:.3f}" if idx==0 else f"{value:.1f}"
            bar_width=value/ceiling*length
            if name == "pi-native":
                elements.append(f'<rect x="{x-3}" y="{yy-14}" width="{w+6}" height="20" rx="3" fill="#202b38"/>')
                elements.append(f'<text x="{x}" y="{yy}" font-size="13" fill="#d2e8ff" font-weight="500">Pi Native</text>')
                elements.append(f'<rect data-series="pi-native-local" x="{start}" y="{yy-11}" width="{bar_width:.2f}" height="12" rx="1" fill="#257de0"/>')
                elements.append(f'<text x="{x+w}" y="{yy}" text-anchor="end" font-size="13" fill="#d2e8ff" font-weight="500">{label}</text>')
            else:
                elements.append(f'<text x="{x}" y="{yy}" font-size="13">{escape(name)}</text>')
                elements.append(f'<rect x="{start}" y="{yy-10}" width="{bar_width:.2f}" height="10" fill="{color}"/>')
                elements.append(f'<text x="{x+w}" y="{yy}" text-anchor="end" font-size="13">{label}</text>')
    panel(16, 65, width-32, "Whole-run score CU", "Published beta CU · Pi Native uncalibrated raw CU", 0)
    if mobile:
        panel(16, 475, width-32, "Peak CPU", "% of one core · Pi Native sampled peak", 1)
        panel(16, 885, width-32, "Peak RSS", "Published MB · Pi Native MiB", 2)
    else:
        panel(16, 475, (width-48)/2, "Peak CPU", "% of one core · Pi Native sampled peak", 1)
        panel((width+16)/2, 475, (width-48)/2, "Peak RSS", "Published MB · Pi Native MiB", 2)
    elements.append('</g></svg>')
    return "\n".join(elements)+"\n"

(ASSETS / "resource-cohorts.svg").write_text(apply_reference_theme(resource_chart(900, False)))
(ASSETS / "resource-cohorts-mobile.svg").write_text(apply_reference_theme(resource_chart(360, True)))


# Verified by benchmark/superbash-search-recovery.mjs.
SEARCH_RETURNED_BYTES = (1398, 33)
SEARCH_CALLS = (2, 1)

def evidence_svg(title, desc, width, height, content):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-labelledby="t d">\n'
        f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>\n'
        f'<rect width="{width}" height="{height}" fill="#191919"/>\n'
        f'<g font-family="{FONT}" fill="#eeeeee">' + "\n".join(content) + "</g></svg>\n"
    )

def search_recovery_chart(width):
    items = []
    for i, (title, values) in enumerate((("Returned result size (bytes)", SEARCH_RETURNED_BYTES),
                                        ("Tool calls", SEARCH_CALLS))):
        y = 20 + 126*i
        items.append(f'<text x="16" y="{y+15}" font-size="18" font-weight="500">{title}</text>')
        for j, label in enumerate(("Broad search, then page", "Focused search")):
            v=values[j]; yy=y+44+33*j; bars=width-220
            color=REFERENCE_BLUE if j else REFERENCE_PEER
            items.append(f'<text x="16" y="{yy}" font-size="13">{label}</text>')
            items.append(f'<rect x="163" y="{yy-10}" width="{max(2, bars*v/max(values)):.2f}" height="12" rx="2" fill="{color}"/>')
            items.append(f'<text x="{width-16}" y="{yy}" text-anchor="end" font-size="13">{v:,}</text>')
        items.append(f'<line x1="16" y1="{y+102}" x2="{width-16}" y2="{y+102}" stroke="#303030"/>')
    items.append('<text x="16" y="278" font-size="12" fill="#a3a3a3">Same match. Returned bytes are not model tokens.</text>')
    return evidence_svg("Search recovery fixture", "Broad search then paging returned 1,398 bytes in two calls. Focused search returned 33 bytes in one call, with the same match.", width, 300, items)

for wide, postfix in ((True, ""), (False, "-mobile")):
    (ASSETS / f"search-recovery{postfix}.svg").write_text(apply_reference_theme(search_recovery_chart(680 if wide else 360)))

def benchmark_intro(width, mobile):
    height=224 if mobile else 130
    labels=(("30.5% fewer","Uncached input tokens"),("12.5% lower","Estimated cost per pass"),("12.72 s vs 13.14 s","Observed median task time"))
    items=['<text x="16" y="23" font-size="14" font-weight="500">Try Pi Native</text>',
           '<text x="16" y="42" font-size="12" fill="#a3a3a3">Fresh setup and existing Pi installations</text>',
           f'<line x1="16" x2="{width-16}" y1="54" y2="54" stroke="#303030"/>']
    for i,(value,label) in enumerate(labels):
        x=16 if mobile else 16+224*i
        y=78+53*i if mobile else 83
        items.append(f'<text x="{x}" y="{y}" font-size="22" font-weight="500" fill="#d2e8ff">{value}</text>')
        items.append(f'<text x="{x}" y="{y+19}" font-size="13" fill="#a3a3a3">{label}</text>')
    return evidence_svg("Try Pi Native", "In a matched run against Microsoft FreeHand, Pi Native used 30.5 percent fewer uncached input tokens and had 12.5 percent lower estimated cost per pass. Observed median time was 12.72 vs 13.14 seconds; no repeatable speed lead was established.", width, height, items)

for width in (680,360):
    name="benchmark-intro.svg" if width==680 else "benchmark-intro-mobile.svg"
    (ASSETS/name).write_text(apply_reference_theme(benchmark_intro(width,width==360)))
