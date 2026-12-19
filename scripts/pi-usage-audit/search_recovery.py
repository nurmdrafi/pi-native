"""Count logged recovery choices locally without opening recovery files."""
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import PurePath

from shell_audit import shell_shape, simple_args


class SearchRecovery:
    fields = ('clippedWithReceipt', 'pagedSearches', 'pageCalls', 'pageResults',
              'rerunSearches', 'exactRerunCalls', 'failedWithReceipt')

    def __init__(self):
        self.counts = defaultdict(Counter)
        self.reset()

    def reset(self):
        self.pending = {}
        self.receipts = {}
        self.last_search = {}

    def observe(self, ts, message):
        role = message.get('role')
        if role == 'user':
            self.reset()
        elif role == 'assistant':
            for block in message.get('content', []):
                if isinstance(block, dict) and block.get('type') == 'toolCall':
                    self.call(ts, block)
        elif role == 'toolResult':
            self.result(ts, message)

    def call(self, ts, block):
        args, key = block.get('arguments'), block.get('id')
        if not isinstance(args, dict) or not isinstance(key, str):
            return
        tool = block.get('name')
        if tool == 'superbash':
            command = args.get('command')
            words = simple_args(command)
            if words and PurePath(words[0]).name == 'rg':
                family = 'simpleRg'
            elif words is None and shell_shape(command).startswith('search'):
                family = 'compoundSearchLike'
            else:
                return
            digest = (family, sha256(command.encode('utf-8', errors='replace')).digest())
            prior = self.last_search.get(digest)
            if prior and 0 <= (ts - prior['at']).total_seconds() < 300:
                self.counts[family]['exactRerunCalls'] += 1
                self.counts[family]['rerunSearches'] += not prior.get('rerun')
                prior['rerun'] = True
            self.pending[key] = (tool, digest)
        elif tool == 'piread':
            path = args.get('path')
            offset, limit = args.get('offset'), args.get('limit')
            if (not isinstance(path, str) or type(limit) is not int or limit < 1 or
                    (offset is not None and (type(offset) is not int or offset < 1)) or
                    args.get('hits') is not None):
                return
            prior = self.receipts.get(path)
            if prior and 0 <= (ts - prior['at']).total_seconds() < 300:
                self.counts[prior['family']]['pageCalls'] += 1
                self.pending[key] = (tool, prior)

    def result(self, ts, message):
        key = message.get('toolCallId')
        if not isinstance(key, str):
            return
        pending = self.pending.pop(key, None)
        if not pending or pending[0] != message.get('toolName'):
            return
        tool, value = pending
        if tool == 'piread':
            if message.get('isError') is not True:
                self.counts[value['family']]['pageResults'] += 1
                self.counts[value['family']]['pagedSearches'] += not value.get('paged')
                value['paged'] = True
            return
        details = message.get('details')
        path = details.get('fullOutputPath') if isinstance(details, dict) else None
        if isinstance(path, str) and path.startswith('/'):
            family = value[0]
            if message.get('isError') is True:
                self.counts[family]['failedWithReceipt'] += 1
                return
            self.counts[family]['clippedWithReceipt'] += 1
            receipt = {'at': ts, 'family': family}
            self.receipts[path] = receipt
            self.last_search[value] = receipt

    def summary(self):
        return {
            **{key: self.counts['simpleRg'][key] for key in self.fields},
            'compoundSearchLike': {key: self.counts['compoundSearchLike'][key] for key in self.fields},
        }


class SuperbashRecovery:
    """Link explicit saved-output reads; never read the referenced files."""

    families = ('search', 'build', 'test', 'git diff', 'install', 'shell/other')
    fields = ('calls', 'results', 'receipts', 'errorReceipts',
              'readCalls', 'successfulReads', 'receiptsReadSuccessfully')

    def __init__(self):
        self.counts = {family: Counter() for family in self.families}
        self.sessions = 0
        self.new_session()

    def new_session(self):
        self.active = False
        self.reset_turn()

    def reset_turn(self):
        self.pending = {}
        self.receipts = {}

    @staticmethod
    def read_path(command):
        if not isinstance(command, str) or any(c in command for c in '\r\n$`'):
            return None
        words = simple_args(command)
        if not words:
            return None
        exe, args = PurePath(words[0]).name, words[1:]
        if len(args) >= 2 and args[-2] == '--':
            args.pop(-2)
        if exe == 'cat' and len(args) == 1:
            return args[0]
        if exe in ('head', 'tail') and len(args) == 3 and args[0] in ('-n', '-c') and args[1].isascii() and args[1].isdigit():
            return args[-1]
        if exe == 'sed' and len(args) == 3 and args[0] == '-n':
            page = args[1].removesuffix('p').split(',')
            if args[1].endswith('p') and len(page) in (1, 2) and all(part.isascii() and part.isdigit() for part in page):
                return args[-1]
        return None

    def observe(self, ts, message):
        role = message.get('role')
        if role == 'user':
            self.reset_turn()
        elif role == 'assistant':
            # Results from calls in this batch are not yet visible.
            for block in message.get('content', []):
                if isinstance(block, dict) and block.get('type') == 'toolCall':
                    self.call(ts, block)
        elif role == 'toolResult':
            self.result(ts, message)

    def call(self, ts, block):
        args, key, tool = block.get('arguments'), block.get('id'), block.get('name')
        if tool != 'superbash' or not isinstance(args, dict) or not isinstance(key, str):
            return
        command = args.get('command')
        if not isinstance(command, str):
            return
        if not self.active:
            self.sessions += 1
            self.active = True
        family = shell_shape(command).removesuffix(' (bounded)')
        self.counts[family]['calls'] += 1
        prior = self.receipts.get(self.read_path(command))
        if prior and 0 <= (ts - prior['at']).total_seconds() < 300:
            self.counts[prior['family']]['readCalls'] += 1
        else:
            prior = None
        self.pending[key] = (family, prior)

    def result(self, ts, message):
        key = message.get('toolCallId')
        if message.get('toolName') != 'superbash' or not isinstance(key, str):
            return
        pending = self.pending.pop(key, None)
        if pending is None:
            return
        family, prior = pending
        counts = self.counts[family]
        counts['results'] += 1
        failed = message.get('isError') is True
        if prior and not failed:
            source = self.counts[prior['family']]
            source['successfulReads'] += 1
            if not prior['read']:
                source['receiptsReadSuccessfully'] += 1
                prior['read'] = True
        details = message.get('details')
        path = details.get('fullOutputPath') if isinstance(details, dict) else None
        if isinstance(path, str) and path.startswith('/'):
            counts['receipts'] += 1
            counts['errorReceipts'] += int(failed)
            self.receipts[path] = {'at': ts, 'family': family, 'read': False}

    def summary(self):
        return {
            'sessions': self.sessions,
            **{key: sum(c[key] for c in self.counts.values()) for key in self.fields},
            'byCommandFamily': {
                family: {key: counts[key] for key in self.fields}
                for family, counts in self.counts.items() if counts
            },
        }
