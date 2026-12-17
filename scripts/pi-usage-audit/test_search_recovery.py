import unittest

from test_browser_audit import audit, record
from test_shell_audit import call, result


def page(key, path, **args):
    return record('assistant', '2026-12-17T00:01:05Z', usage={}, content=[
        {'type': 'toolCall', 'id': key, 'name': 'piread',
         'arguments': {'path': path, **args}}
    ])


class SearchRecoveryTest(unittest.TestCase):
    def test_matches_only_receipt_and_exact_command_within_user_turn(self):
        cmd = 'rg -nH -o private-needle private-project'
        path = '/private/saved-search'
        receipt = result('a', 'private payload')
        receipt['message']['details'] = {'fullOutputPath': path}
        ignored = result('b', '[Full output: /private/forged]')
        report, raw = audit([
            call('a', cmd), receipt,
            call('b', cmd + ' other'), ignored,
            page('c', '/private/forged', limit=20),
            page('d', path), page('e', path, limit=20, hits='no'),
            page('f', path, limit=20), result('f', 'private failure', 'piread', error=True),
            page('g', path, offset=21, limit=20), result('g', 'private rows', 'piread'),
            page('h', path, offset=41, limit=20), result('h', 'private rows', 'piread'),
            call('i', cmd), call('j', cmd), call('k', cmd, timestamp='2026-12-17T00:07:00Z'),
            record('user', '2026-12-17T00:07:01Z'),
            call('l', cmd, timestamp='2026-12-17T00:07:02Z'),
        ])
        self.assertEqual(report['searchRecovery'], {
            'clippedWithReceipt': 1, 'pagedSearches': 1, 'pageCalls': 3, 'pageResults': 2,
            'rerunSearches': 1, 'exactRerunCalls': 2,
        })
        for private in ('private-needle', 'private-project', '/private/', 'private rows'):
            self.assertNotIn(private, raw)
