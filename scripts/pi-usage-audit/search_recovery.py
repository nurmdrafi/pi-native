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
