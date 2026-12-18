"""Summarize shell workload with fixed labels, never commands or result text."""

import re
import shlex
from collections import Counter, defaultdict
from pathlib import PurePath

TOOLS = ('bash', 'superbash')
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


GIT_GLOBAL = {'--no-pager', '--paginate', '-p', '-P', '--no-optional-locks',
              '--no-replace-objects', '--literal-pathspecs'}
GIT_VALUE = {'-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env'}
RG_VALUE = {'-e', '--regexp', '-f', '--file', '-g', '--glob', '-t', '--type',
            '-T', '--type-not', '-m', '--max-count', '-A', '--after-context',
            '-B', '--before-context', '-C', '--context', '-M', '--max-columns'}
RG_SWITCH = {'-n', '--line-number', '-H', '--with-filename', '-i', '--ignore-case',
             '-S', '--smart-case', '-F', '--fixed-strings', '-s', '--case-sensitive',
             '--hidden', '--no-config', '--no-heading', '-l', '--files-with-matches',
             '--files', '-o', '--only-matching'}


def simple_args(command):
    """Parse a simple command for classification only; never execute it."""
    if not isinstance(command, str):
        return None
    try:
        lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        lexer.commenters = ''
        args = list(lexer)
    except ValueError:
        return None
    if not args or any(re.fullmatch(r'[|;&<>()]+', token) for token in args):
        return None
    return args


def explicit_mode(command):
    """Recognize stable forms of simple Git and rg calls, without running them."""
    args = simple_args(command)
    if not args:
        return None
    executable = PurePath(args[0]).name
    if executable == 'git':
        i = 1
        while i < len(args):
            option = args[i]
            if option in GIT_GLOBAL:
                i += 1
            elif option in GIT_VALUE:
                i += 2
            elif '=' in option and option.split('=', 1)[0] in GIT_VALUE:
                i += 1
            else:
                break
        if i >= len(args) or args[i] not in ('diff', 'show'):
            return None
        separator = args.index('--', i + 1) if '--' in args[i + 1:] else len(args)
        options = args[i + 1:separator]
        if any(arg in ('--stat', '--name-only', '--name-status', '--shortstat', '--numstat')
               or arg.startswith('--stat=') for arg in options):
            return 'gitSummary'
        return 'gitFocusedPatch' if separator + 1 < len(args) else None
    if executable != 'rg':
        return None
    files, matches = False, False
    i = 1
    while i < len(args):
        option = args[i]
        if option in RG_VALUE:
            i += 2
            continue
        if (re.fullmatch(r'-[mMABC][0-9]+', option) or
                option.split('=', 1)[0] in RG_VALUE or
                option.startswith(('--color=', '--sort='))):
            i += 1
            continue
        short = option if re.fullmatch(r'-[nHiFsSlo]+', option) else ''
        if option not in RG_SWITCH and not short:
            break
        files |= option in ('--files-with-matches', '--files') or 'l' in short
        matches |= option == '--only-matching' or 'o' in short
        i += 1
    return 'searchFiles' if files else 'searchMatchedText' if matches else None


class ShellAudit:
    def __init__(self):
        self.counts = defaultdict(Counter)
        self.modes = defaultdict(Counter)

    def call(self, label, command):
        class_name = label.removesuffix(' (bounded)')
        self.counts[class_name].update(calls=1, boundedCalls=int(label != class_name))
        mode = explicit_mode(command)
        if mode:
            self.modes[mode]['calls'] += 1
        return mode

    def retry(self, label):
        self.counts[label.removesuffix(' (bounded)')]['retriesAfterError'] += 1

    def result(self, label, text, error, clipped, mode=None):
        name = label.removesuffix(' (bounded)')
        name = name if name in CLASSES else 'unmatched'
        size = len(text.encode('utf-8', errors='replace'))
        large = size >= 1500
        stats = dict(results=1, bytes=size, errors=int(error), clipped=int(clipped),
                     largeResults=int(large), largeBytes=size if large else 0)
        self.counts[name].update(stats)
        if mode:
            self.modes[mode].update(stats)

    def summary(self):
        return {'byClass': {name: {key: stats[key] for key in FIELDS}
                            for name, stats in self.counts.items()},
                'explicitModes': {name: self.modes[name]['calls'] for name in
                                  ('gitSummary', 'gitFocusedPatch', 'searchFiles', 'searchMatchedText')},
                'byExplicitMode': {name: dict(stats) for name, stats in self.modes.items()
                                   if stats['calls']}}
