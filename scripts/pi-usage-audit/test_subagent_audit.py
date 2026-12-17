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
            'repeatResults': {'suppressed': 1, 'errors': 0, 'acknowledged': 0, 'queued': 0, 'otherResults': 0, 'withoutResult': 0},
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
            'repeatResults': {'suppressed': 1, 'errors': 0, 'acknowledged': 0, 'queued': 0, 'otherResults': 0, 'withoutResult': 0},
        })

    def test_repeat_outcomes_are_linked_to_the_exact_call(self):
        a = {'name': 'private-worker', 'message': 'private-task'}
        report, raw = audit([
            call('a', **a),
            call('b', **a), outcome('b', status='steered'),
            outcome('a', error='private error'),
            call('c', **a),
            call('other', name='private-worker', message='different'),
            outcome('other', status='duplicate'),
        ])
        r = report['subagents']['subagent_message']
        self.assertEqual(r['repeatedAttempts'], 2)
        self.assertEqual(r['suppressed'], 1)
        self.assertEqual(r['repeatResults'], {
            'suppressed': 0, 'errors': 0, 'acknowledged': 1, 'queued': 0,
            'otherResults': 0, 'withoutResult': 1,
        })
        self.assertNotIn('private', raw)
