import unittest

from test_browser_audit import BEFORE, audit, record


def call(key, command, tool='pibash', timestamp='2026-12-17T00:01:00Z'):
    return record('assistant', timestamp, usage={}, content=[
        {'type': 'toolCall', 'id': key, 'name': tool, 'arguments': {'command': command}}
    ])


def result(key, text, tool='pibash', error=False):
    return record('toolResult', toolCallId=key, toolName=tool, isError=error,
                  content=[{'type': 'text', 'text': text}])


class ShellAuditTest(unittest.TestCase):
    def test_class_counters_have_bytes_failures_retries_and_no_payload(self):
        diff = 'git diff --stat'
        search = "rg -nH -o 'private-token' private-dir"
        clipped = '界' * 501 + '\n[Full output at: /private/spill]'
        report, raw = audit([
            call('a', diff, timestamp=BEFORE), result('a', 'cross-window'),
            call('b', diff), result('b', 'private failure', error=True),
            call('c', diff), result('c', 'summary'),
            call('d', 'git diff -- "private file"'), result('d', 'private patch'),
            call('e', search, tool='bash'), result('e', clipped, tool='bash'),
            call('f', 'rg -l -- private-token private-dir'), result('f', 'private-path'),
            call('g', 'node --test private-test'), result('g', 'test output'),
            call('h', 'git diff --stat && rg something private-dir'), result('h', 'combined'),
        ])
        shell = report['shellOutput']
        self.assertEqual(shell['explicitModes'], {
            'gitSummary': 2, 'gitFocusedPatch': 1, 'searchFiles': 1, 'searchMatchedText': 1,
        })
        diff_stats = shell['byClass']['git diff']
        self.assertEqual((diff_stats['calls'], diff_stats['results'], diff_stats['errors'],
                          diff_stats['retriesAfterError']), (4, 5, 1, 1))
        self.assertEqual(shell['byClass']['search']['largeBytes'], len(clipped.encode()))
        self.assertEqual(shell['byClass']['search']['clipped'], 1)
        self.assertEqual(shell['byClass']['test']['results'], 1)
        for private in ('private-token', 'private failure', 'private file', '/private/spill'):
            self.assertNotIn(private, raw)
