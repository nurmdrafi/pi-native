#!/usr/bin/env node
/**
 * Block-recovery audit — measures what the model does after a permission-gate
 * block and how big the block messages are, across every logged session
 * .jsonl under the sessions tree (per-project directories).
 *
 * For every isError toolResult whose text starts with a gate prefix it records:
 *   - family counts and message sizes (median / mean / p90 / max chars)
 *   - recovery: all calls in the next assistant batch succeed before the next
 *     user message; same-family blocks, other failures and missing results
 *     do not count as recovery.
 *
 * Regression gate for the 2026-10-06 block-reason diet: exit 1 when one-shot
 * recovery < 85% on a sample of >= 10 blocks (small samples stay advisory).
 *
 * Run: node tests/tools/audit/block-recovery.mjs [--advisory] [--by-family] [--since ISO] [sessionsRoot]
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gateFamilyOf } from '../../gate/gate-labels.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
function parseOptions() {
	try {
		const { values, positionals } = parseArgs({
			options: { advisory: { type: 'boolean' }, 'by-family': { type: 'boolean' }, since: { type: 'string' } },
			allowPositionals: true,
		});
		if (positionals.length > 1) throw new Error('Expected at most one sessions directory');
		const since = values.since === undefined ? undefined : Date.parse(values.since);
		if (since !== undefined && (!/(?:Z|[+-]\d{2}:\d{2})$/.test(values.since) || !Number.isFinite(since))) {
			throw new Error('--since needs an ISO timestamp with a timezone');
		}
		return { advisory: values.advisory, byFamily: values['by-family'], since,
			sessions: resolve(positionals[0] ?? join(ROOT, 'sessions')) };
	} catch (err) {
		console.error(err.message);
		process.exit(2);
	}
}

const { advisory, byFamily, since, sessions: SESSIONS } = parseOptions();

let files = [];
try {
	files = readdirSync(SESSIONS, { recursive: true, encoding: 'utf8' })
		.filter((f) => String(f).endsWith('.jsonl'))
		.map((f) => join(SESSIONS, String(f)));
} catch {
	console.error(`no sessions dir at ${SESSIONS}`);
	process.exit(1);
}

const blocks = []; // { family, size, next: 'acted' | 'reblock' | 'end' | 'other-block' }
for (const file of files) {
	const events = [];
	const results = new Map();
	for (const line of readFileSync(file, 'utf8').split('\n')) {
		if (!line.includes('"role"')) continue;
		let record;
		try {
			record = JSON.parse(line);
		} catch {
			continue;
		}
		const msg = record?.message;
		if (msg?.role === 'user' || msg?.role === 'assistant') {
			const calls = msg.role === 'assistant' && Array.isArray(msg.content)
				? msg.content.filter((c) => c?.type === 'toolCall').map((c) => c.id)
				: [];
			events.push({ calls });
		} else if (msg?.role === 'toolResult') {
			const txt = (msg.content ?? []).filter((b) => b?.type === 'text').map((b) => b.text).join(' ');
			const family = msg.isError === true ? gateFamilyOf(txt.trimStart()) : null;
			if (typeof msg.toolCallId === 'string') results.set(msg.toolCallId, { isError: msg.isError, family });
			const timestamp = since === undefined ? undefined
				: typeof record.timestamp === 'string' ? Date.parse(record.timestamp)
					: typeof msg.timestamp === 'number' ? msg.timestamp : NaN;
			if (family && (since === undefined || timestamp >= since)) events.push({ family, size: txt.length });
		}
	}
	let nextBatch = [];
	for (let i = events.length - 1; i >= 0; i--) {
		const event = events[i];
		if (event.calls) {
			nextBatch = event.calls.map((id) => results.get(id));
			continue;
		}
		const next = !nextBatch.length ? 'end'
			: nextBatch.every((r) => r?.isError === false) ? 'acted'
			: nextBatch.some((r) => r?.family === event.family) ? 'reblock'
			: 'other-block';
		blocks.push({ family: event.family, size: event.size, next });
	}
}

if (blocks.length === 0) {
	console.log(since === undefined ? 'no permission-gate blocks found in logged sessions'
		: `no permission-gate blocks on or after ${new Date(since).toISOString()}`);
	process.exit(0);
}

const sizes = blocks.map((b) => b.size).sort((a, b) => a - b);
const fams = {};
const rules = {};
for (const b of blocks) fams[b.family] = (fams[b.family] ?? 0) + 1;
for (const [family, count] of Object.entries(fams)) {
	const rule = family.replace(/\s+\([^)]*\)$/, '');
	rules[rule] = (rules[rule] ?? 0) + count;
}
const acted = blocks.filter((b) => b.next === 'acted').length;
const reblock = blocks.filter((b) => b.next === 'reblock').length;
const recovery = acted / blocks.length;

console.log(`blocks=${blocks.length}  one-shot-recovery=${acted} (${Math.round(recovery * 100)}%)  same-family-reblock=${reblock}  other-next=${blocks.length - acted - reblock}`);
console.log('families:', Object.entries(fams).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  '));
console.log('rules:', Object.entries(rules).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  '));
console.log(`size chars: median=${sizes[(sizes.length - 1) >> 1]}  mean=${Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length)}  p90=${sizes[Math.floor(sizes.length * 0.9)]}  max=${sizes[sizes.length - 1]}`);

if (byFamily) {
	const counts = new Map();
	for (const { family, next } of blocks) {
		const row = counts.get(family) ?? { total: 0, acted: 0, reblock: 0, end: 0, 'other-block': 0 };
		row.total++;
		row[next]++;
		counts.set(family, row);
	}
	console.log('By family (most unsuccessful first):');
	const rows = [...counts].sort(([a, x], [b, y]) => (y.total - y.acted) - (x.total - x.acted) || a.localeCompare(b, 'en'));
	for (const [family, row] of rows) {
		console.log(`  ${family}: recovered=${row.acted}/${row.total}  reblocked=${row.reblock}  no-next-batch=${row.end}  other-failure=${row['other-block']}`);
	}
}

if (blocks.length < 10) {
	console.log(`\nADVISORY: ${blocks.length} blocks; at least 10 are needed to assess the 85% target`);
} else if (recovery < 0.85) {
	console.log(`\n${advisory ? 'ADVISORY' : 'FAIL'}: historical one-shot recovery below 85% (${acted}/${blocks.length}); this sample does not establish the cause`);
	if (!advisory) process.exitCode = 1;
} else {
	console.log('\nOK: historical one-shot recovery meets the 85% target');
}
