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
        counts = report['searchRecovery'].copy()
        self.assertFalse(any(counts.pop('compoundSearchLike').values()))
        self.assertEqual(counts, {
            'clippedWithReceipt': 1, 'pagedSearches': 1, 'pageCalls': 3, 'pageResults': 2,
            'rerunSearches': 1, 'exactRerunCalls': 2, 'failedWithReceipt': 0,
        })
        for private in ('private-needle', 'private-project', '/private/', 'private rows'):
            self.assertNotIn(private, raw)

    def test_compound_and_failed_receipts_are_separate(self):
        cmd = 'rg -n private-needle private-project | head -100'
        path = '/private/compound'
        ok = result('a', 'private payload')
        ok['message']['details'] = {'fullOutputPath': path}
        bad = result('b', 'private error', error=True)
        bad['message']['details'] = {'fullOutputPath': '/private/failed'}
        report, raw = audit([
            call('a', cmd), ok,
            call('b', 'rg -n private-needle private-project && false'), bad,
            page('c', path, limit=20), result('c', 'private results', 'piread'),
            page('d', '/private/failed', limit=20),
            call('e', cmd),
        ])
        counts = report['searchRecovery'].copy()
        self.assertEqual(counts.pop('compoundSearchLike'), {
            'clippedWithReceipt': 1, 'failedWithReceipt': 1,
            'pagedSearches': 1, 'pageCalls': 1, 'pageResults': 1,
            'rerunSearches': 1, 'exactRerunCalls': 1,
        })
        self.assertFalse(any(counts.values()))
        self.assertNotIn('/private/', raw)


class SuperbashRecoveryTest(unittest.TestCase):
    def test_failed_build_receipt_exact_shell_reads_and_boundaries(self):
        path = '/private/log with space'
        cmd = 'npm run build'
        failed = result('build', 'private TS2322 payload', error=True)
        failed['message']['details'] = {'fullOutputPath': path}
        unrelated = result('other', f'[Full output: {path}x]')
        report, raw = audit([
            call('build', cmd), failed,
            call('other', 'rg needle tree'), unrelated,
            call('page-a', f"sed -n '1,80p' '{path}'"),
            result('page-a', 'private diagnostics'),
            call('page-b', f"head -n 120 -- '{path}'"),
            result('page-b', 'private diagnostics again'),
            call('page-c', f"tail -n 20 '{path}'"),
            result('page-c', 'read denied', error=True),
            call('forged', f"cat '{path}x'"),
            call('write', f"echo '{path}'"),
            call('compound', f"head -n 2 '{path}' | wc -l"),
            call('wrong-range', f"sed -n '1,80d' '{path}'"),
            call('expired', f"cat '{path}'", timestamp='2026-12-17T00:07:00Z'),
            record('user', '2026-12-17T00:07:01Z'),
            call('new-turn', f"cat '{path}'", timestamp='2026-12-17T00:07:02Z'),
        ])
        counts = report['superbashRecovery']
        self.assertEqual(counts['sessions'], 1)
        self.assertEqual(counts['receipts'], 1)
        self.assertEqual(counts['errorReceipts'], 1)
        self.assertEqual(counts['readCalls'], 3)
        self.assertEqual(counts['successfulReads'], 2)
        self.assertEqual(counts['receiptsReadSuccessfully'], 1)
        self.assertEqual(counts['byCommandFamily']['build']['readCalls'], 3)
        for private in ('/private/', 'TS2322', 'diagnostics again'):
            self.assertNotIn(private, raw)
