#!/usr/bin/env python3
"""Measure local fixtures and saved Pi event timings without contacting a provider."""

import argparse
import json
import math
import subprocess
import tempfile
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import median


BOUND = 100_000
SYMBOL = 'FIXTURE_RETRY_WINDOW'
DIAGNOSTIC = 'FIXTURE_BUILD_ERROR: synthetic diagnostic'
# Fixed local payload only. Neither shell program ever receives text from session logs.
NOISY_JOB = '''i=0
while [ "$i" -lt 3000 ]; do
    printf 'fixture build progress %s\n' "$i"
    i=$((i + 1))
done
printf '%s\n' 'FIXTURE_BUILD_ERROR: synthetic diagnostic' >&2
exit 23'''
BOUNDED_JOB = '''"$1" -c "$2" > "$3" 2>&1
status=$?
tail -n 3 "$3"
exit "$status"'''


def durations(values):
    ordered = sorted(values)
    return {
        'samples': len(ordered),
        'median_ms': median(ordered) if ordered else None,
        'p95_ms': ordered[math.ceil(len(ordered) * .95) - 1] if ordered else None,
    }


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None:
        raise ValueError('timestamp must include its UTC offset')
    return parsed


def history(root, end, days):
    start = end - timedelta(days=days)
    failures = skipped = files = active = context_samples = high_turns = high_sessions = peak = 0
    totals = Counter()
    timed = defaultdict(list)
    for path in root.rglob('*.jsonl'):
        files += 1
        seen = False
        file_peak = 0
        with path.open('rb') as entries:
            for line in entries:
                try:
                    entry = json.loads(line)
                    if not isinstance(entry, dict):
                        raise ValueError('not an entry object')
                    ts = timestamp(entry['timestamp'])
                except (ValueError, TypeError, KeyError, AttributeError):
                    skipped += 1
                    continue
                if not start <= ts < end:
                    continue
                seen = True
                msg = entry.get('message')
                if not isinstance(msg, dict):
                    continue
                role = msg.get('role')
                if role not in ('assistant', 'toolResult'):
                    continue
                totals[role] += 1
                failed = role == 'toolResult' and msg.get('isError') is True
                failures += failed
                d = msg.get('durationMs')
                if type(d) in (int, float) and math.isfinite(d) and d >= 0:
                    timed[role].append(d)
                    if failed:
                        timed['failedToolResult'].append(d)
                if role == 'assistant' and isinstance(msg.get('usage'), dict):
                    usage = msg['usage']
                    i, c = usage.get('input'), usage.get('cacheRead')
                    if type(i) is int and type(c) is int and min(i, c) >= 0:
                        context = i + c
                        context_samples += 1
                        high_turns += context >= BOUND
                        file_peak = max(file_peak, context)
        active += seen
        high_sessions += file_peak >= BOUND
        peak = max(peak, file_peak)
    totals['failedToolResult'] = failures
    return {
        'mode': 'history',
        'window': {'start_inclusive': start.isoformat(), 'end_exclusive': end.isoformat()},
        'files': {'scanned': files, 'active': active},
        'skipped_invalid_entries': skipped,
        'event_durations': {
            k: {'entries': totals[k], **durations(timed[k])}
            for k in ('assistant', 'toolResult', 'failedToolResult')
        },
        'failed_tool_sum_ms_not_wall_time': sum(timed['failedToolResult']),
        'context': {'threshold': BOUND, 'measured_turns': context_samples,
                    'turns_at_or_above': high_turns, 'sessions_at_or_above': high_sessions,
                    'peak': peak if context_samples else None},
        'end_to_end_task_latency': 'unverified; event durations are not task wall time',
    }


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def fixtures(repeat):
    """Exercise local operations, not model adoption of the proposed rules."""
    elapsed = defaultdict(list)
    sizes = {}

    def measure(name, operation):
        start = time.perf_counter_ns()
        result = operation()
        elapsed[name].append((time.perf_counter_ns() - start) / 1_000_000)
        return result

    with tempfile.NamedTemporaryFile(mode='w+', encoding='utf-8') as catalog, \
         tempfile.NamedTemporaryFile() as log:
        catalog.write(''.join(f'row-{i:04d}: synthetic text\n' for i in range(1, 1463)))
        catalog.write(f'symbol: {SYMBOL}\nvalue: 17 seconds\n')
        catalog.write(''.join(f'row-{i:04d}: synthetic text\n' for i in range(1465, 2401)))
        catalog.flush()

        def full_read():
            return Path(catalog.name).read_text(encoding='utf-8')

        def target_read(term, literal=True):
            needle = term if literal else term.casefold()
            with Path(catalog.name).open(encoding='utf-8') as src:
                for number, line in enumerate(src, 1):
                    if needle in (line if literal else line.casefold()):
                        return f'{number}: {line}{number + 1}: {next(src, "")}'
            return ''

        variants = (
            ('read_full', full_read),
            ('read_targeted', lambda: target_read(SYMBOL)),
            ('shell_unbounded', lambda: subprocess.run(['/bin/sh', '-c', NOISY_JOB],
                                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT)),
            ('shell_bounded', lambda: subprocess.run(['/bin/sh', '-c', BOUNDED_JOB, 'fixture',
                                                      '/bin/sh', NOISY_JOB, log.name],
                                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)),
        )
        expected = f'1463: symbol: {SYMBOL}\n1464: value: 17 seconds\n'
        for iteration in range(repeat):
            for name, operation in variants if iteration % 2 == 0 else reversed(variants):
                result = measure(name, operation)
                if name == 'read_full':
                    require('\n'.join(result.splitlines()[1462:1464]) ==
                            f'symbol: {SYMBOL}\nvalue: 17 seconds', 'full read gave wrong evidence')
                    sizes[name] = len(result)
                elif name == 'read_targeted':
                    require(result == expected, 'targeted read lost evidence or line numbers')
                    sizes[name] = len(result)
                else:
                    require(result.returncode == 23, f'{name} changed original status')
                    require(DIAGNOSTIC.encode() in result.stdout, f'{name} lost diagnostic')
                    sizes[name] = len(result.stdout.decode('ascii'))
            require(DIAGNOSTIC.encode() in Path(log.name).read_bytes(), 'saved log lost evidence')

        def retry_fixture():
            # Retry a known symbol after changing the match mode. A separate missing
            # symbol gets a second, different search and is then reported unresolved.
            require(not target_read(SYMBOL.lower()), 'expected case-sensitive lookup to miss')
            require(target_read(SYMBOL.lower(), literal=False) == expected, 'recovery lost evidence')
            missing = 'FIXTURE_UNKNOWN_SYMBOL'
            require(not target_read(missing) and not target_read(missing, literal=False),
                    'expected both missing-symbol attempts to fail')

        def handoff_fixture():
            handoff = {'goal': 'convert verified value to milliseconds', 'state': 'found symbol',
                       'reference': (catalog.name, 1464), 'verified_seconds': 17,
                       'next': 'multiply by 1000'}
            path, line = handoff['reference']
            with Path(path).open(encoding='utf-8') as source:
                evidence = next(text for number, text in enumerate(source, 1) if number == line)
            require(evidence.strip() == f"value: {handoff['verified_seconds']} seconds",
                    'handoff reference did not resolve')
            require(handoff['verified_seconds'] * 1000 == 17_000, 'wrong handoff answer')

        for _ in range(repeat):
            measure('retry_reference_case', retry_fixture)
            measure('handoff_reference_case', handoff_fixture)
    require(sizes['read_targeted'] < sizes['read_full'], 'targeted read did not reduce visible text')
    require(sizes['shell_bounded'] < sizes['shell_unbounded'], 'shell bound did not reduce visible text')
    return {
        'mode': 'fixtures', 'repeat': repeat, 'visible_chars_per_run': sizes,
        'local_operation_durations': {k: durations(v) for k, v in elapsed.items()},
        'checked': ['lookup evidence and line numbers', 'original exit status 23', 'visible diagnostic',
                    'saved diagnostic', 'changed retry reference case', 'handoff reference case'],
        'not_checked': ['LLM compliance and quality', 'task wall time', 'real permission-denial behavior',
                        'live context threshold behavior'],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode', required=True)
    local = modes.add_parser('fixtures', help='run local fixture scenarios')
    local.add_argument('--repeat', type=int, default=3)
    logs = modes.add_parser('history', help='aggregate saved logs without printing payloads')
    logs.add_argument('--sessions', type=Path, default=Path.home() / '.pi/agent/sessions')
    logs.add_argument('--end', required=True, help='exclusive window end with an ISO 8601 UTC offset')
    logs.add_argument('--days', type=int, default=7)
    args = parser.parse_args()
    if args.mode == 'fixtures':
        if args.repeat < 1:
            parser.error('--repeat must be positive')
        result = fixtures(args.repeat)
    else:
        if args.days < 1 or not args.sessions.is_dir():
            parser.error('--days must be positive and --sessions must be an existing directory')
        try:
            end = timestamp(args.end)
        except ValueError as exc:
            parser.error(str(exc))
        result = history(args.sessions, end, args.days)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
