import unittest

from test_browser_audit import BEFORE, audit, record


def call(key, tool='subagent_message', timestamp='2026-12-17T00:01:00Z', **args):
    return record('assistant', timestamp, content=[
        {'type': 'toolCall', 'id': key, 'name': tool, 'arguments': args}
    ])


def outcome(key, **details):
    return record('toolResult', toolCallId=key, toolName='subagent_message', details=details, content=[])


class SubagentAuditTest(unittest.TestCase):
    def test_exact_follow_ups_respect_window_and_user_boundary(self):
        args = {'name': 'private-worker', 'message': 'private-task'}
        report, raw = audit([
            call('before', timestamp=BEFORE, **args), outcome('before', status='started'),
            call('a', **args), outcome('a', status='steered'),
            call('b', name=' private-worker ', message=' private-task '), outcome('b', status='duplicate'),
            record('user', content='private input'),
            call('c', **args), outcome('c', error='private error'),
            call('d', timestamp='2026-12-17T00:06:00Z', **args),
        ])
        self.assertEqual(report['subagents']['sessionsWithWorkerCalls'], 1)
        self.assertEqual(report['subagents']['subagent_message'], {
            'calls': 4, 'results': 3, 'repeatedAttempts': 1, 'suppressed': 1,
            'errors': 1, 'acknowledged': 1, 'queued': 0, 'otherResults': 0, 'withoutResult': 1,
        })
        for private in ('private-worker', 'private-task', 'private input', 'private error'):
            self.assertNotIn(private, raw)

    def test_parallel_work_and_exact_duplicate_dispatch_are_distinct(self):
        args = {'agent': 'private-worker', 'task': 'private-task', 'files': ['private-a']}
        report, _ = audit([
            call('a', 'subagent', **args), outcome('a', status='queued'),
            call('b', 'subagent', **{**args, 'files': ['private-b']}), outcome('b', status='started'),
            call('c', 'subagent', **args), outcome('c', deduplicated=True, queued=True),
        ])
        self.assertEqual(report['subagents']['subagent'], {
            'calls': 3, 'results': 3, 'repeatedAttempts': 1, 'suppressed': 1,
            'errors': 0, 'acknowledged': 1, 'queued': 1, 'otherResults': 0, 'withoutResult': 0,
        })
