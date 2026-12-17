"""In-window worker-tool counts; never serialize task or message identity."""

import hashlib
import json
from collections import Counter

TOOLS = ('subagent', 'subagent_message')


class SubagentAudit:
    def __init__(self):
        self.counts = {tool: Counter() for tool in TOOLS}
        self.repeat_results = {tool: Counter() for tool in TOOLS}
        self.sessions = 0
        self.new_session()

    def new_session(self):
        self._seen = {}
        self._pending = {}
        self._used = False

    def observe(self, timestamp, message):
        role = message.get('role')
        if role == 'user':
            self._seen.clear()
        elif role == 'assistant':
            for call in message.get('content', []):
                if isinstance(call, dict) and call.get('type') == 'toolCall':
                    self._call(timestamp, call)
        elif role == 'toolResult':
            self._result(message)

    def _call(self, timestamp, call):
        tool = call.get('name')
        if tool not in TOOLS:
            return
        if not self._used:
            self.sessions += 1
            self._used = True
        counts = self.counts[tool]
        counts['calls'] += 1
        call_id = call.get('id')
        if isinstance(call_id, str):
            self._pending[call_id] = (tool, False)
        args = call.get('arguments')
        if not isinstance(args, dict):
            return
        if tool == 'subagent_message':
            name, message = args.get('name'), args.get('message')
            if not isinstance(name, str) or not isinstance(message, str):
                return
            args = [name.strip(), message.strip()]
        fingerprint = hashlib.sha256(json.dumps(args, sort_keys=True).encode()).digest()
        key = (tool, fingerprint)
        previous = self._seen.get(key)
        self._seen[key] = timestamp
        if previous is not None and 0 <= (timestamp - previous).total_seconds() < 300:
            counts['repeatedAttempts'] += 1
            if isinstance(call_id, str):
                self._pending[call_id] = (tool, True)

    def _result(self, message):
        key = message.get('toolCallId')
        pending = self._pending.pop(key, None) if isinstance(key, str) else None
        if pending is None:
            return
        tool, repeated = pending
        counts = self.counts[tool]
        counts['results'] += 1
        details = message.get('details')
        details = details if isinstance(details, dict) else {}
        status = details.get('status')
        if details.get('deduplicated') is True or status == 'duplicate':
            outcome = 'suppressed'
        elif message.get('isError') is True or details.get('error'):
            outcome = 'errors'
        elif status in ('started', 'steered'):
            outcome = 'acknowledged'
        elif status == 'queued':
            outcome = 'queued'
        else:
            outcome = 'otherResults'
        counts[outcome] += 1
        if repeated:
            self.repeat_results[tool][outcome] += 1

    def summary(self):
        fields = ('calls', 'results', 'repeatedAttempts', 'suppressed',
                  'errors', 'acknowledged', 'queued', 'otherResults')
        return {'sessionsWithWorkerCalls': self.sessions, **{
            tool: {**{key: counts[key] for key in fields},
                   'withoutResult': counts['calls'] - counts['results'],
                   'repeatResults': {**{key: self.repeat_results[tool][key] for key in fields[3:]},
                                     'withoutResult': counts['repeatedAttempts'] - sum(self.repeat_results[tool].values())}}
            for tool, counts in self.counts.items()
        }}
