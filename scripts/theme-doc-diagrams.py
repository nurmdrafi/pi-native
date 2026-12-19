"""Apply the shared documentation palette without changing diagram data."""
from argparse import ArgumentParser
from base64 import b64encode
from textwrap import wrap
from html import escape
from json import loads
from pathlib import Path
import re
import xml.etree.ElementTree as ET

parser = ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true", help="report theme drift without writing files")
CHECK = parser.parse_args().check
DRIFT = []

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs/assets"
THEME = loads((ASSETS / "benchmark-theme.json").read_text())
FONT = THEME["typography"]["fontFamily"]
NS = "http://www.w3.org/2000/svg"
E = f"{{{NS}}}"
ET.register_namespace("", NS)
ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")

def tokens(mode):
    return "".join(f"--doc-{name}:{values[mode]};" for name, values in THEME["colors"].items())

def adaptive(selector):
    return f"{selector}{{{tokens('light')}}}@media (prefers-color-scheme:dark){{{selector}{{{tokens('dark')}}}}}"

def write(path, content):
    if not path.exists() or path.read_text() != content:
        if CHECK:
            DRIFT.append(str(path.relative_to(ROOT)))
        else:
            path.write_text(content)

marks = ("frontend", "backend", "database", "external", "security", "cloud", "messagebus")
aliases = {
    "bg":"surface-1", "mask":"surface-1", "text":"text-primary", "text-muted":"text-secondary",
    "text-dim":"text-muted", "text-faint":"text-muted", "grid":"border",
    "lane-fill":"bg-neutral", "lane-stroke":"border", "arrow":"text-secondary", "arrow-emphasis":"blue",
    "accent":"blue", "card":"bg-neutral", "surface":"surface-1", "border":"border", "border-strong":"border-strong",
}
for kind in marks:
    aliases[kind+"-fill"] = "bg-accent" if kind == "backend" else "bg-neutral"
    aliases[kind+"-stroke"] = "blue" if kind == "backend" else "border-strong"

def viewer_style():
    pairs = "".join(f"--{key}:var(--doc-{role}) !important;" for key,role in aliases.items())
    return ('<style id="pi-native-documentation-theme">'
            f'html[data-theme="light"]{{{tokens("light")}{pairs}}}'
            f'html[data-theme="dark"]{{{tokens("dark")}{pairs}}}'
            f'body,button,input,select,.diagram-container svg text{{font-family:{FONT} !important}}'
            'body,.diagram-container{background:var(--doc-surface-1) !important;color:var(--doc-text-primary)}'
            '.diagram-container svg .c-grid{visibility:hidden}'
            '.diagram-container svg .t-primary{font-weight:500 !important}'
            '.diagram-container svg .a-emphasis,.diagram-container svg .m-emphasis{color:var(--doc-blue)}'
            '</style>')

arch_style = """
text{font-family:FONT!important}
.t-primary{fill:var(--doc-text-primary);font-weight:500}
.t-secondary,.t-muted,.t-edge-default,.t-edge-dashed,.t-cloud{fill:var(--doc-text-secondary)}
.t-edge-emphasis{fill:var(--doc-text-accent)}
.c-grid{visibility:hidden}
.c-mask{fill:var(--doc-surface-1);stroke:none}
.c-region{stroke:var(--doc-border-strong)}
.a-default,.a-dashed,.a-security{stroke:var(--doc-text-secondary)}
.a-emphasis,.s-backend{stroke:var(--doc-blue)}
.m-default,.m-dashed,.m-security,.sigil-fill{fill:var(--doc-text-secondary)}
.m-emphasis{fill:var(--doc-blue)}
svg>rect:first-of-type{fill:var(--doc-surface-1)}
svg>rect[width="100%"][height="100%"]{fill:var(--doc-surface-1)}
[data-graph-role="automatic-crossover-underlay"]{stroke:var(--doc-surface-1)}
""".replace("FONT",FONT)
for kind in marks:
    arch_style += f".c-{kind}{{fill:var(--doc-{aliases[kind+'-fill']});stroke:var(--doc-{aliases[kind+'-stroke']})}}\n"
for mode in ("light","dark"):
    path=ASSETS / "architecture" / f"pi-native-{mode}.svg"
    raw=re.sub(r'<style id="pi-native-documentation-theme">.*?</style>', "",path.read_text(),flags=re.S)
    raw=re.sub(r"[ \t]+(?=\n|$)", "", raw)
    i=raw.index(">")+1
    write(path,raw[:i]+f'<style id="pi-native-documentation-theme">svg{{{tokens(mode)}}}{arch_style}</style>'+raw[i:])

hist = {
    "#0d1117":"surface-1", "#e6edf3":"text-primary", "#8b949e":"text-secondary",
    "#21262d":"border", "#30363d":"border-strong", "#58a6ff":"blue", "#6e7681":"gray",
}
for name in ("all-tools","bench-footprint","bench-speed"):
    p=ASSETS / "benchmarks" / (name+".svg")
    raw=re.sub(r'<style id="pi-native-documentation-theme">.*?</style>', "",p.read_text(),flags=re.S)
    raw=re.sub(r'(fill|stroke)="(#[\da-fA-F]{6})"', lambda m:f'data-doc-{m[1]}="{hist[m[2].lower()]}"' if m[2].lower() in hist else m[0],raw)
    style=adaptive("svg")+f"text{{font-family:{FONT}}}"
    for attr in ("fill","stroke"):
        for role in hist.values():
            style+=f'[data-doc-{attr}="{role}"]{{{attr}:var(--doc-{role})}}'
    style+='[data-doc-fill="gray"]{fill-opacity:.5}'
    # Preserve contrast for numbers printed inside bars in the historical charts.
    style+='text[data-doc-fill="surface-1"]{fill:var(--doc-text-primary);paint-order:stroke;stroke:var(--doc-surface-1);stroke-width:2px;stroke-linejoin:round}'
    style+='text[data-doc-fill="blue"]{fill:var(--doc-text-accent)}'
    i=raw.index(">")+1
    write(p,raw[:i]+f'<style id="pi-native-documentation-theme">{style}</style>'+raw[i:])

def portable_flow(svg):
    """Inline paint defaults for SVG viewers that lack CSS custom properties."""
    roles = set()

    def convert(match):
        attr, role = match.groups()
        roles.add((attr, role))
        color = THEME["colors"][role]["light"]
        return f'{attr}="{color}" data-doc-{attr}="{role}"'

    svg = re.sub(r'(fill|stroke)="var\(--doc-([\w-]+)\)"', convert, svg)
    def paint(mode):
        colors = {name: value[mode] for name, value in THEME["colors"].items()}
        selectors = "".join(f'[data-doc-{attr}="{role}"]{{{attr}:{colors[role]};}}'
                            for attr, role in sorted(roles))
        return (f'text{{fill:{colors["text-primary"]};}}.sub{{fill:{colors["text-secondary"]};}}'
                f'.acc,.branch{{fill:{colors["text-accent"]};}}' + selectors)
    return svg.replace("</style>", paint("light")
                       + "@media (prefers-color-scheme: dark){" + paint("dark") + "}</style>", 1)


def flow(filename,title,desc,steps,branches):
    width=360
    step_height=77
    height=72+len(steps)*step_height+len(branches)*53
    elements=[
        f'<svg xmlns="{NS}" viewBox="0 0 {width} {height}" role="img" aria-labelledby="t d">',
        f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>',
        f'<style>{adaptive("svg")}text{{font-family:{FONT};fill:var(--doc-text-primary)}}.sub{{fill:var(--doc-text-secondary)}}.acc{{fill:var(--doc-text-accent)}}</style>',
        f'<rect width="{width}" height="{height}" fill="var(--doc-surface-1)"/>',
        '<defs><marker id="arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4 0 8Z" fill="var(--doc-text-secondary)"/></marker></defs>',
        f'<text x="16" y="30" font-size="22" font-weight="500">{escape(title)}</text>',
        '<line x1="16" y1="46" x2="344" y2="46" stroke="var(--doc-border)"/>']
    for index,(label,sub,primary) in enumerate(steps):
        y=57+index*step_height
        fill="bg-accent" if primary else "bg-neutral"
        border="blue" if primary else "border"
        elements.append(f'<rect x="16" y="{y}" width="328" height="58" rx="6" fill="var(--doc-{fill})" stroke="var(--doc-{border})"/>')
        elements.append(f'<text x="29" y="{y+24}" font-size="18" font-weight="500">{escape(label)}</text>')
        elements.append(f'<text x="29" y="{y+44}" font-size="13" class="sub">{escape(sub)}</text>')
        if index+1<len(steps):
            elements.append(f'<line x1="180" x2="180" y1="{y+58}" y2="{y+step_height-2}" stroke="var(--doc-text-secondary)" marker-end="url(#arrow)"/>')
    for index,(label,sub) in enumerate(branches):
        y=65+len(steps)*step_height+index*53
        elements.append(f'<line x1="16" x2="344" y1="{y-12}" y2="{y-12}" stroke="var(--doc-border)"/>')
        elements.append(f'<text x="16" y="{y+5}" font-size="14" font-weight="500" class="acc">{escape(label)}</text>')
        elements.append(f'<text x="16" y="{y+24}" font-size="12" class="sub">{escape(sub)}</text>')
    elements.append("</svg>\n")
    path=ASSETS/"architecture"/filename
    output=portable_flow("\n".join(elements))
    ET.fromstring(output)
    write(path,output)

flow("pi-native-mobile.svg","pi-native runtime",
     "Pi calls Superbash, which submits once to a Rust worker to execute the command. Preview and exit status return to Pi. A recovery file can be saved when needed. On-demand tools connect to external services only when used.",
     [("Pi session","Official CLI; sends the tool call",False),
      ("Superbash","Pi extension; submits the command once",True),
      ("Rust worker and local shell","Worker starts on use; shell runs the command",False),
      ("Tool result","Preview and exit status return to Pi",True)],
     [("Save if needed","Worker writes a local recovery file."),
      ("On-demand tools","pidx, browser and Rex; Chrome or Rex when used.")])
flow("freehand-profile.svg","Freehand profile",
     "User request goes to standard Pi with repository guidance, then to Superbash and the Rust worker. The worker returns a compact result and exit status, or saves large output to a recovery log. Pi can activate optional extensions explicitly or pidx on a matching history request.",
     [("User request","Standard Pi CLI and repository guidance",False),
      ("Superbash","Default shell tool",True),
      ("Rust shell worker","Runs the command",False),
      ("Compact result","Returns output preview and exit status",True)],
     [("Large output","The Rust worker saves a local recovery log."),
      ("Explicit invocation","Pi activates optional extensions and tool schemas."),
      ("Matching history request","Pi activates pidx for that turn.")])
flow("superbash-execution.svg","Superbash execution",
     "The Superbash extension calls the Rust worker in serve mode. The worker runs the shell and reads its output before returning a bounded preview, exit status and recovery reference for large output.",
     [("Superbash extension","Receives the tool call",True),
      ("Rust worker","Runs in --serve mode",False),
      ("Shell process and readers","Runs the command and reads its output",False),
      ("Bounded result","Returns a preview and exit status",True)],
     [("Large output","The tool returns a recovery reference.")])

def pidx_flow():
    title = "pidx session indexing"
    desc = ("pidx scans session files and compares their size and modification time with the cache. "
            "Unchanged sessions replay cached bytes. New or changed sessions are parsed once and cached. "
            "The extension emits an extract file and a compact pointer rather than loading the corpus into context.")
    parts = [
        f'<svg xmlns="{NS}" viewBox="0 0 360 363" role="img" aria-labelledby="t d">',
        f'<title id="t">{title}</title><desc id="d">{escape(desc)}</desc>',
        f'<style>{adaptive("svg")}text{{font-family:{FONT};fill:var(--doc-text-primary)}}.sub{{fill:var(--doc-text-secondary)}}.branch{{fill:var(--doc-text-accent)}}</style>',
        '<rect width="360" height="363" fill="var(--doc-surface-1)"/>',
        f'<text x="16" y="30" font-size="22" font-weight="500">{title}</text>',
        '<line x1="16" y1="46" x2="344" y2="46" stroke="var(--doc-border)"/>',
        '<defs><marker id="a" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4 0 8Z" fill="var(--doc-text-secondary)"/></marker></defs>',
    ]
    def node(x,y,w,label,sub,primary=False):
        fill,border=("bg-accent","blue") if primary else ("bg-neutral","border")
        parts.extend([
            f'<rect x="{x}" y="{y}" width="{w}" height="56" rx="6" fill="var(--doc-{fill})" stroke="var(--doc-{border})"/>',
            f'<text x="{x+12}" y="{y+23}" font-size="16" font-weight="500">{escape(label)}</text>',
            f'<text x="{x+12}" y="{y+42}" font-size="12" class="sub">{escape(sub)}</text>'])
    def arrow(points):
        parts.append(f'<polyline points="{points}" fill="none" stroke="var(--doc-text-secondary)" marker-end="url(#a)"/>')
    node(16,58,328,"Scan session files","Compare size and modification time")
    node(16,159,158,"Replay cache","Reuse cached bytes",True)
    node(186,159,158,"Parse JSONL","Cache the new extract")
    node(16,259,328,"Return a compact pointer","Extracts stay on disk by default",True)
    arrow("180,114 180,129 95,129 95,158")
    arrow("180,129 265,129 265,158")
    arrow("95,215 95,239 180,239 180,258")
    parts.append('<polyline points="265,215 265,239 180,239" fill="none" stroke="var(--doc-text-secondary)"/>')
    parts.append('<text x="79" y="150" text-anchor="end" font-size="12" class="branch">Unchanged</text>')
    parts.append('<text x="277" y="150" font-size="12" class="branch">Changed</text>')
    parts.append('<text x="16" y="343" font-size="12" class="sub">A matching history request can load pidx on demand.</text>')
    parts.append("</svg>\n")
    svg = portable_flow("\n".join(parts))
    ET.fromstring(svg)
    write(ASSETS / "architecture" / "pidx-indexing.svg", svg)

pidx_flow()


def archived_mobile(stem, spec):
    nodes = spec.get("nodes", spec.get("components", []))
    edges = spec.get("edges", spec.get("connections", []))
    by = {n["id"]: n for n in nodes}
    assert nodes and all(e["from"] in by and e["to"] in by for e in edges), stem
    ordered = dict.fromkeys([*spec.get("mainPath", []), *(n["id"] for n in nodes)])
    meta = spec["meta"]
    parts = []
    def text(x,y,value,size,kind="",weight="400"):
        attr = f' class="{kind}"' if kind else ""
        parts.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}"{attr}>{escape(value)}</text>')
    def lines(value, count):
        return wrap(value,count,break_long_words=True,break_on_hyphens=True) or [""]
    y=26
    for l in lines(meta["title"],27):
        text(16,y,l,21,weight="500"); y+=24
    text(16,y+3,"Historical profile · narrow-screen view",12,"sub")
    y+=17
    if meta.get("subtitle"):
        for l in lines(meta["subtitle"],45):
            text(16,y+4,l,12,"sub"); y+=16
    y+=11
    parts.append(f'<line x1="16" y1="{y}" x2="344" y2="{y}" stroke="var(--doc-border)"/>')
    y+=12
    lanes={l["id"]:l["label"] for l in spec.get("lanes",[])}
    for i,ident in enumerate(ordered):
        node=by[ident]
        labels=lines(node["label"],32)
        subs=lines(node["sublabel"],42) if node.get("sublabel") else []
        lane=lanes.get(node.get("lane"))
        links=[]
        for e in edges:
            if e["from"]==ident:
                pre=(e["label"]+" → ") if e.get("label") else "Next → "
                links.extend(lines(pre+by[e["to"]]["label"],42))
        height=22+19*len(labels)+16*len(subs)+15*len(links)+(15 if lane else 0)+(6 if links else 0)
        active=ident in spec.get("mainPath",[]) or node.get("type")=="backend"
        bg,edge=("bg-accent","blue") if active else ("bg-neutral","border")
        parts.append(f'<rect x="16" y="{y}" width="328" height="{height}" rx="6" fill="var(--doc-{bg})" stroke="var(--doc-{edge})"/>')
        cursor=y+20
        if lane:
            text(29,cursor,lane,12,"sub"); cursor+=16
        for l in labels:
            text(29,cursor,l,16,weight="500"); cursor+=19
        for l in subs:
            text(29,cursor,l,13,"sub"); cursor+=16
        if links: cursor+=4
        for l in links:
            text(29,cursor,l,12,"acc"); cursor+=15
        y+=height+10
    head=(f'<svg xmlns="{NS}" viewBox="0 0 360 {y+6}" role="img" aria-labelledby="t d">'
          f'<title id="t">{escape(meta["title"])}</title><desc id="d">Historical pipeline; each card lists the outgoing connections for that step.</desc>'
          f'<style>{adaptive("svg")}text{{font-family:{FONT};fill:var(--doc-text-primary)}}.sub{{fill:var(--doc-text-secondary)}}.acc{{fill:var(--doc-text-accent)}}</style>'
          f'<rect width="360" height="{y+6}" fill="var(--doc-surface-1)"/>')
    svg=portable_flow(head+"\n"+"\n".join(parts)+"\n</svg>\n")
    ET.fromstring(svg)
    write(ASSETS/"diagrams"/f"{stem}-mobile.svg",svg)
    return svg

def responsive_viewer(path, svg):
    raw=re.sub(r'<style id="pi-native-documentation-theme">.*?</style>\n?', "",path.read_text(),flags=re.S)
    raw=re.sub(r'<aside id="pi-native-mobile-diagram">.*?</aside>\n?', "",raw,flags=re.S)
    css=(
        '<style id="pi-native-documentation-theme">'
        '#pi-native-mobile-diagram{display:none}'
        '@media(max-width:600px){'
        'html body{height:auto!important;overflow:auto!important}'
        '#pi-native-mobile-diagram{display:block;margin:0 auto;max-width:32rem;padding:12px}'
        '#pi-native-mobile-diagram img{display:block;width:100%;height:auto}'
        '#pi-native-mobile-diagram label{display:block;margin:0 0 12px}'
        'html body:has(#pi-native-mobile-mode:not(:checked))>:not(#pi-native-mobile-diagram):not(script):not(style){display:none!important}}'
        '</style>'
    )
    base_style=viewer_style()
    style=base_style.removesuffix("</style>")+css.split(">",1)[1]
    assert raw.count("</head>")==1
    raw=raw.replace("</head>",style+"\n</head>",1)
    data=b64encode(svg.encode()).decode()
    aside=('<aside id="pi-native-mobile-diagram"><label><input id="pi-native-mobile-mode" type="checkbox"> '
           'Show interactive canvas below</label>'
           f'<img src="data:image/svg+xml;base64,{data}" alt="Narrow-screen diagram with the historical steps and their connections."></aside>\n')
    raw,count=re.subn(r'<body\b[^>]*>\n?',lambda m:m[0].rstrip("\n")+"\n"+aside,raw,count=1)
    assert count==1,path
    write(path,raw)

for path in sorted((ASSETS/"diagrams").glob("*.html")):
    stem=path.stem
    spec=path.with_name(stem+".workflow.json")
    if not spec.exists():
        spec=path.with_suffix(".json")
    svg=archived_mobile(stem,loads(spec.read_text()))
    responsive_viewer(path,svg)


def archived_mobile_benchmarks():
    # Frozen labels from the existing historical graphs; the desktop SVGs remain the evidence.
    dims = {name: ASSETS/"benchmarks"/(name+".svg") for name in ("all-tools", "bench-footprint", "bench-speed")}
    def original_labels(path):
        return ["".join(e.itertext()).strip() for e in ET.parse(path).iter(E+"text")]
    def group(items, step):
        assert len(items) % step == 0, items
        return [items[i:i+step] for i in range(0,len(items),step)]
    def sections(seq, markers):
        indices=[next(i for i,t in enumerate(seq) if t.startswith(m)) for m in markers]
        end=next((i for i,t in enumerate(seq) if t.startswith(("bars exactly","sources:"))),len(seq))
        return [(seq[i],seq[i+1:j]) for i,j in zip(indices,indices[1:]+[end])]
    def numeric(label):
        m=re.search(r'\d[\d,.]*',label)
        assert m,label
        number=float(m[0].replace(",",""))
        return number*1000 if label.endswith(" s") else number

    for name,path in dims.items():
        labels=original_labels(path)
        if name=="all-tools":
            panels=[]
            for header,rows in sections(labels,("A —","B —")):
                entries=[(label,base,native,ratio) for base,native,label,ratio in group(rows[6:],4)]
                panels.append((header,entries))
        elif name=="bench-speed":
            panels=[(header,group(rows,4)) for header,rows in sections(labels,("A ·","B ·"))]
        else:
            panels=[(header,group(rows[2:] if header.startswith("C") else rows,4))
                    for header,rows in sections(labels,("A ·","B ·","C ·"))]
        parts=[]
        def tx(x,y,text,size,kind="",weight=400):
            css=f' class="{kind}"' if kind else ""
            parts.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}"{css}>{escape(text)}</text>')
        y=27
        for line in wrap(labels[0],28):
            tx(16,y,line,21,weight=500); y+=25
        for line in wrap(labels[1],40):
            tx(16,y,line,13,"sub"); y+=17
        y+=8
        for heading, rows in panels:
            parts.append(f'<line x1="16" y1="{y}" x2="344" y2="{y}" stroke="var(--doc-border)"/>')
            y+=21
            for line in wrap(heading,36):
                tx(16,y,line,16,weight=500); y+=18
            y+=2
            for label,base,native,ratio in rows:
                tx(16,y,label,15,weight=500)
                tx(344,y,ratio,13,"acc")
                parts[-1]=parts[-1].replace('<text ','<text text-anchor="end" ',1)
                max_value=max(numeric(base),numeric(native))
                for desc,value,fill in (("Cold" if heading.startswith("C") else "Baseline",base,"gray"),
                                        ("Warm" if heading.startswith("C") else "Native",native,"blue")):
                    y+=23
                    tx(16,y,desc,14,"sub")
                    tx(344,y,value,14)
                    parts[-1]=parts[-1].replace('<text ','<text text-anchor="end" ',1)
                    parts.append(f'<rect x="100" y="{y-9}" width="{max(2,109*numeric(value)/max_value):.2f}" height="8" rx="2" fill="var(--doc-{fill})"'+(' opacity=".5"' if fill=="gray" else "")+'/>')
                y+=33
        endnotes=labels[next((i for i,t in enumerate(labels) if t.startswith(("bars exactly","sources:"))),len(labels)):]
        for note in endnotes:
            for line in wrap(note,48):
                tx(16,y,line,11,"sub"); y+=15
            y+=5
        head=(f'<svg xmlns="{NS}" viewBox="0 0 360 {y+3}" role="img" aria-labelledby="t d">'
              f'<title id="t">{escape(labels[0])}</title><desc id="d">Historical measurements reformatted for narrow screens; values are unchanged.</desc>'
              f'<style>{adaptive("svg")}text{{font-family:{FONT};fill:var(--doc-text-primary)}}.sub{{fill:var(--doc-text-secondary)}}.acc{{fill:var(--doc-text-accent)}}</style>'
              f'<rect width="360" height="{y+3}" fill="var(--doc-surface-1)"/>')
        svg=portable_flow(head+"\n"+ "\n".join(parts)+"\n</svg>\n")
        ET.fromstring(svg)
        write(path.with_name(name+"-mobile.svg"),svg)

archived_mobile_benchmarks()

if CHECK:
    if DRIFT:
        raise SystemExit("Diagram theme is out of date:\n" + "\n".join(DRIFT))
    print("Documentation diagram theme is current.")
