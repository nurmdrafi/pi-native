"""In-window worker-tool counts; never serialize task or message identity."""

import hashlib
import json
from collections import Counter

TOOLS = ('subagent', 'subagent_message')


class SubagentAudit:
    def __init__(self):
        self.counts = {tool: Counter() for tool in TOOLS}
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
        key = call.get('id')
        if isinstance(key, str):
            self._pending[key] = tool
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

    def _result(self, message):
        key = message.get('toolCallId')
        tool = self._pending.pop(key, None) if isinstance(key, str) else None
        if tool is None:
            return
        counts = self.counts[tool]
        counts['results'] += 1
        details = message.get('details')
        details = details if isinstance(details, dict) else {}
        status = details.get('status')
        if details.get('deduplicated') is True or status == 'duplicate':
            counts['suppressed'] += 1
        elif message.get('isError') is True or details.get('error'):
            counts['errors'] += 1
        elif status in ('started', 'steered'):
            counts['acknowledged'] += 1
        elif status == 'queued':
            counts['queued'] += 1
        else:
            counts['otherResults'] += 1

    def summary(self):
        fields = ('calls', 'results', 'repeatedAttempts', 'suppressed',
                  'errors', 'acknowledged', 'queued', 'otherResults')
        return {'sessionsWithWorkerCalls': self.sessions, **{
            tool: {**{key: counts[key] for key in fields},
                   'withoutResult': counts['calls'] - counts['results']}
            for tool, counts in self.counts.items()
        }}
