import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

AUDIT = Path(__file__).with_name('audit.py')
BEFORE = '2026-12-16T23:58:00Z'
INSIDE = '2026-12-17T00:01:00Z'


def record(role, timestamp=INSIDE, **data):
    return {'timestamp': timestamp, 'message': {'role': role, **data}}


def batch(*calls, timestamp=INSIDE):
    return record('assistant', timestamp, usage={}, content=[
        {'type': 'toolCall', 'name': 'browser', 'id': key,
         'arguments': {'tool': tool, 'args': {'pageId': page, 'includeSnapshot': inline,
                                            'url': 'https://secret.example/path'}}}
        for key, tool, page, inline in calls
    ])


def result(key, text='', error=False, details=None):
    return record('toolResult', toolCallId=key, toolName='browser',
                  isError=error, details=details,
                  content=[{'type': 'text', 'text': text}])


def audit(records):
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / 'private-session.jsonl').write_text('\n'.join(map(json.dumps, [
            {'type': 'session', 'timestamp': BEFORE, 'id': 'private-session', 'cwd': '/private/path'},
            *records,
        ])))
        completed = subprocess.run([sys.executable, str(AUDIT), '--sessions', folder,
                                    '--start', '2026-12-17T00:00:00Z',
                                    '--end', '2026-12-18T00:00:00Z', '--summary-json'],
                                   capture_output=True, text=True, check=True)
        return json.loads(completed.stdout), completed.stdout


class BrowserAudit(unittest.TestCase):
    def test_compact_breakdown_only_exports_counts(self):
        rows = []
        for tool in ('__find__', '__probe__', '__network__', '__region__', '__wait__', 'private-action'):
            call_id = 'private-id-' + tool
            rows += [batch((call_id, tool, 1, False)), result(call_id, '界 private-text output was truncated')]
        report, raw = audit(rows)
        self.assertEqual(set(report['browserActions']), {'__find__', '__probe__', '__network__', '__region__', '__wait__', 'other'})
        wait = report['browserActions']['__wait__']
        self.assertEqual(wait['bytes'], wait['chars'] + 2)
        self.assertEqual(wait['clipped'], 0)
        for secret in ('secret.example', '/private/path', 'private-id', 'private-text', 'private-action'):
            self.assertNotIn(secret, raw)

    def test_click_followups_respect_tab_batch_and_user_boundary(self):
        report, _ = audit([
            batch(('old', 'click', 8, True), timestamp=BEFORE), result('old', 'old outcome'),
            batch(('a', 'click', 1, True), ('b', 'click', 2, False)),
            result('a', '[truncated to 40 lines / 2 KB; full output: /private/foo]'),
            result('b', 'OK'),
            batch(('c', 'take_snapshot', 2, False)), result('c'),
            batch(('d', '__wait__', 1, False)), result('d'),
            batch(('e', 'click', 4, False)), result('e'),
            batch(('f', '__wait__', 4, False), ('g', '__probe__', 4, False)),
            batch(('h', 'click', 3, False)), result('h', details={'truncated': True}),
            record('user', content='private next request'),
            batch(('i', '__find__', 3, False)), result('i'),
            batch(('j', 'click', 3, True)), result('j', error=True),
        ])
        self.assertEqual(report['browserClickFollowups'], {
            'successful': 4, 'inlineSnapshot': 1, 'inlineSnapshotClipped': 1,
            'nextSameTab': {'take_snapshot': 1, '__wait__': 1, 'mixedBatch': 1, 'unobserved': 1},
        })
        self.assertEqual(report['browserActions']['click']['clipped'], 2)


if __name__ == '__main__':
    unittest.main()
