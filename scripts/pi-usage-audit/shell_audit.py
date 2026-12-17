"""Summarize shell workload with fixed labels, never commands or result text."""

import re
import shlex
from collections import Counter, defaultdict

TOOLS = ('bash', 'pibash')
RULES = (
    ('install', r'\b(?:npm|pnpm|yarn|bun|pip3?|brew|uv)\s+(?:i|install|add|sync)\b'),
    ('test', r'\b(?:pytest|vitest|jest|cargo test|go test|bun test|(?:pnpm|npm|yarn) (?:run )?test|node --test)\b'),
    ('build', r'\b(?:(?:npm|pnpm|yarn|cargo|go|bun) (?:run )?build|make|tsc|vite build)\b'),
    ('git diff', r'\bgit\s+(?:diff|show)\b'),
    ('search', r'\b(?:rg|grep|find|fd)\s'),
)
BOUNDED = re.compile(r'\|\s*(?:head|tail|wc|cut)\b|--max-count\b|(?:^|\s)-m\s*\d|--stat\b|--name-only\b')
CLASSES = {'shell/other', *(name for name, _ in RULES)}
FIELDS = ('calls', 'results', 'bytes', 'errors', 'clipped', 'largeResults',
          'largeBytes', 'boundedCalls', 'retriesAfterError')


def shell_shape(command):
    if not isinstance(command, str):
        return 'shell/other'
    label = next((name for name, pattern in RULES if re.search(pattern, command)), 'shell/other')
    return label + ' (bounded)' if label != 'shell/other' and BOUNDED.search(command) else label


def explicit_mode(command):
    """Recognize simple Git and rg calls only; compound commands stay unclassified."""
    if not isinstance(command, str) or re.search(r'[|;&\n]', command):
        return None
    try:
        args = shlex.split(command)
    except ValueError:
        return None
    if args[:2] in (['git', 'diff'], ['git', 'show']):
        separator = args.index('--') if '--' in args else len(args)
        options = args[2:separator]
        if any(arg in ('--stat', '--name-only', '--name-status', '--shortstat', '--numstat')
               or arg.startswith('--stat=') for arg in options):
            return 'gitSummary'
        return 'gitFocusedPatch' if separator + 1 < len(args) else None
    if args[:1] == ['rg']:
        for option in args[1:]:
            if option == '--':
                break
            if option in ('--files-with-matches', '--files') or re.fullmatch(r'-[nHiFl]+', option) and 'l' in option:
                return 'searchFiles'
            if option == '--only-matching' or re.fullmatch(r'-[nHiFo]+', option) and 'o' in option:
                return 'searchMatchedText'
    return None


class ShellAudit:
    def __init__(self):
        self.counts = defaultdict(Counter)
        self.modes = Counter()

    def call(self, label, command):
        class_name = label.removesuffix(' (bounded)')
        self.counts[class_name].update(calls=1, boundedCalls=int(label != class_name))
        mode = explicit_mode(command)
        if mode:
            self.modes[mode] += 1

    def retry(self, label):
        self.counts[label.removesuffix(' (bounded)')]['retriesAfterError'] += 1

    def result(self, label, text, error, clipped):
        name = label.removesuffix(' (bounded)')
        name = name if name in CLASSES else 'unmatched'
        size = len(text.encode('utf-8', errors='replace'))
        large = size >= 1500
        self.counts[name].update(results=1, bytes=size, errors=int(error), clipped=int(clipped),
                                 largeResults=int(large), largeBytes=size if large else 0)

    def summary(self):
        return {'byClass': {name: {key: stats[key] for key in FIELDS}
                            for name, stats in self.counts.items()},
                'explicitModes': {name: self.modes[name] for name in
                                  ('gitSummary', 'gitFocusedPatch', 'searchFiles', 'searchMatchedText')}}
