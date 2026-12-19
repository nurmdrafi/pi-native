"""Export Archify's rendered architecture SVG with static light/dark paints for GitHub."""
import re, sys, xml.etree.ElementTree as E
src, theme, dest = sys.argv[1:]
html = open(src).read()
root = E.fromstring(re.search(r'<svg viewBox="[^"]+"[^>]*data-node-ui.*?</svg>', html, re.S).group())
E.register_namespace('', 'http://www.w3.org/2000/svg')
ns = '{http://www.w3.org/2000/svg}'
dark = theme == 'dark'
bg, mask, text, muted, line = ('#020617','#0f172a','#f1f5f9','#a5b4c8','#94a3b8') if dark else ('#f4f5f7','#ffffff','#111827','#526071','#64748b')
colors = {'frontend':('#083344','#22d3ee') if dark else ('#e4f7fa','#0891b2'),
          'backend':('#064e3b','#34d399') if dark else ('#e5f6ef','#059669'),
          'database':('#2e2052','#a78bfa') if dark else ('#f0e9ff','#7c3aed'),
          'external':('#1e293b','#94a3b8') if dark else ('#e9edf2','#64748b'),
          'security':('#501329','#fb7185') if dark else ('#fce8ed','#e11d48'),
          'cloud':('#462a0b','#fbbf24') if dark else ('#fff1d6','#d97706'),
          'messagebus':('#4c2812','#fb923c') if dark else ('#ffedd5','#ea580c')}
accent = colors['backend'][1]
for parent in root.iter():
    for child in list(parent):
        if child.tag == ns+'style' or child.get('data-legend-kind') or child.get('data-graph-role') == 'legend':
            parent.remove(child)
# The generated legend describes generic node kinds, which are visible in the cards.
for child in list(root):
    if child.get('data-legend') or child.get('data-graph-role') == 'legend' or child.get('data-legend-root') or child.get('data-legend') is not None or child.get('class') == 'legend':
        root.remove(child)
for e in root.iter():
    cl = e.get('class','').split()
    e.attrib.pop('style',None)
    for c in cl:
        if c.startswith('c-') and c[2:] in colors:
            fill, stroke = colors[c[2:]]
            e.set('fill',fill); e.set('stroke',stroke)
        elif c == 'c-mask':
            e.set('fill',mask); e.set('stroke','none')
        elif c == 'c-region':
            e.set('fill','none'); e.set('stroke',colors['cloud'][1]); e.set('stroke-dasharray','6 4')
        elif c == 'c-grid':
            e.set('stroke','#182335' if dark else '#e0e5eb'); e.set('fill','none')
        elif c.startswith('t-'):
            color = text if c == 't-primary' else muted
            if c == 't-edge-emphasis': color = accent
            if c == 't-edge-dashed': color = colors['database'][1]
            if c == 't-cloud': color = colors['cloud'][1]
            e.set('fill',color); e.set('font-family','Arial, Helvetica, sans-serif')
            if e.get('data-node-label') is not None: e.set('font-size','16')
            elif e.get('data-detail') == 'context' and e.tag == ns+'text': e.set('font-size','12')
        elif c.startswith('a-'):
            e.set('fill','none'); e.set('stroke',accent if c=='a-emphasis' else line)
            e.set('stroke-width','2'); e.set('stroke-linecap','round')
            if c=='a-dashed': e.set('stroke-dasharray','5 4')
        elif c.startswith('m-'):
            e.set('fill',accent if c=='m-emphasis' else line)
        elif c.startswith('s-') and c[2:] in colors:
            e.set('stroke',colors[c[2:]][1]);e.set('fill','none');e.set('stroke-width','1.6')
    if e.tag == ns+'text' and any(c.startswith('t-edge-') for c in cl): e.set('font-size','10')
    if e.get('data-graph-role') == 'automatic-crossover-underlay':
        e.set('stroke',bg)
    if 'sigil-fill' in cl: e.set('fill',muted);e.set('stroke','none')
root.set('xmlns:xlink','http://www.w3.org/1999/xlink')
root.set('width',root.get('viewBox').split()[2]);root.set('height',root.get('viewBox').split()[3])
root.set('role','img')
w,h=map(int,root.get('viewBox').split()[2:]); h-=40; root.set('viewBox',f'0 0 {w} {h}');root.set('height',str(h))
for el in root.iter(ns+'desc'): el.text='Pi calls Superbash, which submits once to a Rust worker. The shell runs the command; the tool returns status and preview, with a recovery file when needed. Optional tools connect to separate services on demand.'
root.insert(2,E.Element(ns+'rect',{'width':'100%','height':'100%','fill':bg}))
E.ElementTree(root).write(dest,encoding='unicode',xml_declaration=False)
