//! pidx — incremental index/extract for pi session logs.
//!
//! Parses `<sessions-dir>/<project>/<ISO-ts>_<uuid>.jsonl` transcripts into
//! compact per-session extracts (turns, tool calls with param hashes, tool
//! results, compactions, skill loads). Files are keyed by (size, mtime_ns);
//! unchanged files reuse the cached extract from the store, so runs are
//! O(changes), not O(archive). The store keeps a small header of byte ranges
//! plus the raw extract bytes, so a warm run replays unchanged sessions
//! without re-parsing or re-serializing them. OS-agnostic: std only + mtime, no watchers.
//!
//! Output: one JSON line per session (newest first) to --out (default
//! stdout); a summary JSON line to stderr. Exit 0 on success even with
//! individually unparseable files (they yield an extract with zero turns).
//!
//! Extract schema (consumed by session-audit's fast path; mirrors
//! parser.mjs semantics exactly — see PARITY notes inline):
//!   {v:2, sessionId, project, path, turns:[{rid,ts,model,usage}],
//!    calls:[{id,name,ts,rid,ph,path,cmd}], results:[{id,ts,err,bytes,blk?}],
//!    compactions, skills:{name:uses}}

mod audit;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use std::collections::{BTreeMap, HashMap};
use std::env;
use std::error::Error;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const ACTIVE_SESSION_MS: u128 = 5 * 60 * 1000; // parity: discover.mjs invariant 5
const IMAGE_BYTES_ESTIMATE: u64 = 4_000;

// ---------------------------------------------------------------- time

/// tsMs parity (parser.mjs): number >1e12 as-is else ×1000; digit-strings
/// same; ISO strings parsed; everything else None (JS NaN).
fn ts_ms(v: &Value) -> Option<i64> {
    match v {
        Value::Number(n) => n.as_f64().and_then(|f| {
            if f.is_finite() {
                Some((if f > 1e12 { f } else { f * 1000.0 }) as i64)
            } else {
                None
            }
        }),
        Value::String(s) => {
            if !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) {
                let n: f64 = s.parse().ok()?;
                Some((if n > 1e12 { n } else { n * 1000.0 }) as i64)
            } else {
                parse_iso_ms(s)
            }
        }
        _ => None,
    }
}

/// Date.parse subset: YYYY-MM-DD[ T]HH:MM[:SS[.fff…]][Z|±HH(:MM|MM)|±HHMM].
/// Date-only = UTC midnight (JS spec). Unhandled shapes → None (NaN).
fn parse_iso_ms(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() < 10 || !b[..4].iter().all(u8::is_ascii_digit) || b[4] != b'-' {
        return None;
    }
    let num = |r: std::ops::Range<usize>| -> Option<i64> {
        let sl = s.get(r)?;
        if sl.bytes().all(|c| c.is_ascii_digit()) && !sl.is_empty() {
            sl.parse().ok()
        } else {
            None
        }
    };
    let (y, mo, d) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let mut ms = days_from_civil(y, mo, d)? * 86_400_000;
    if b.len() == 10 {
        return Some(ms);
    }
    if b[10] != b'T' && b[10] != b't' && b[10] != b' ' {
        return None;
    }
    let mut i = 11;
    let need = |i: &mut usize, len: usize| -> Option<i64> {
        let digits = b.get(*i..*i + len)?;
        let value = digits.iter().try_fold(0i64, |n, digit| {
            digit.is_ascii_digit().then(|| n * 10 + i64::from(*digit - b'0'))
        })?;
        *i += len;
        Some(value)
    };
    let hh: i64 = need(&mut i, 2)?;
    if b.get(i) != Some(&b':') {
        return None;
    }
    i += 1;
    let mi: i64 = need(&mut i, 2)?;
    let mut sec = 0i64;
    let mut frac = 0i64;
    if b.get(i) == Some(&b':') {
        i += 1;
        sec = need(&mut i, 2)?;
        if b.get(i) == Some(&b'.') {
            i += 1;
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                if i - start < 3 {
                    frac = frac * 10 + i64::from(b[i] - b'0');
                }
                i += 1;
            }
            frac *= 10i64.pow(3 - (i - start).min(3) as u32);
        }
    }
    ms += ((hh * 60 + mi) * 60 + sec) * 1000 + frac;
    // timezone
    let mut off_min: i64 = 0;
    match b.get(i) {
        None => return None, // JS treats bare datetime w/o tz as local — sessions are always Z; NaN keeps parity honest
        Some(b'Z') | Some(b'z') => {}
        Some(b'+') | Some(b'-') => {
            let sign = if b[i] == b'+' { -1 } else { 1 };
            i += 1;
            let oh: i64 = need(&mut i, 2)?;
            let om = if b.get(i) == Some(&b':') {
                i += 1;
                need(&mut i, 2)?
            } else if b.len() >= i + 2 && b[i..].len() == 2 {
                need(&mut i, 2)?
            } else {
                0
            };
            off_min = sign * (oh * 60 + om);
        }
        _ => return None,
    }
    Some(ms + off_min * 60_000)
}

/// Days-from-civil (Howard Hinnant) — valid 1970±, no leap-year tables.
fn days_from_civil(y: i64, m: i64, d: i64) -> Option<i64> {
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn iso_string(ms: i64) -> Option<String> {
    let day = ms.div_euclid(86_400_000);
    let rem = ms.rem_euclid(86_400_000);
    let (y, mo, d) = civil_from_days(day);
    if !(0..=9999).contains(&y) {
        return None;
    }
    Some(format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        y,
        mo,
        d,
        rem / 3_600_000,
        (rem / 60_000) % 60,
        (rem / 1000) % 60,
        rem % 1000
    ))
}

fn iso_of(v: &Value) -> Option<String> {
    iso_string(ts_ms(v)?)
}

// ---------------------------------------------------------------- extract

/// contentBytes parity (parser.mjs): string → utf8 len; array → text bytes
/// + flat 4000/image; anything else 0.
fn content_bytes(v: &Value) -> u64 {
    match v {
        Value::String(s) => s.len() as u64,
        Value::Array(a) => {
            let mut n = 0u64;
            for b in a {
                if let Some(Value::String(t)) = b.get("text") {
                    n += t.len() as u64;
                } else if b.get("type").and_then(Value::as_str) == Some("image") {
                    n += IMAGE_BYTES_ESTIMATE;
                }
            }
            n
        }
        _ => 0,
    }
}

#[cfg(test)]
mod gate_family_tests {
    use super::*;

    #[test]
    fn classifies_block_reasons() {
        assert_eq!(audit::family("Anchor Guard (Unread): 'x' not read this session"), Some("anchor"));
        assert_eq!(audit::family("Token Economy (Re-run): blocked"), Some("tokens"));
        assert_eq!(audit::family("    Loop Guard (R11): stop retrying"), Some("loop"));
    }

    #[test]
    fn ignores_mid_stream_mentions_and_plain_output() {
        assert_eq!(audit::family("index.ts:88: // Anchor Guard blocks this"), None);
        assert_eq!(audit::family("Search finished"), None);
        assert_eq!(audit::family("ok\n"), None);
    }
}

fn js_stringify(v: &Value) -> String {
    // serde_json compact output matches JS JSON.stringify for shared shapes
    // (preserve_order keeps object key insertion order; ryu shortest == JS
    // shortest round-trip floats).
    match v {
        Value::Null => "null".into(),
        other => other.to_string(),
    }
}

/// paramHash parity (parser.mjs NORMALIZERS): identical hash = mechanically
/// duplicate invocation.
fn param_hash(name: &str, input: &Value) -> String {
    let norm: String = match name {
        "read" => {
            let g = |k: &str, d: &str| match input.get(k) {
                Some(Value::String(s)) => s.clone(),
                Some(Value::Number(n)) => n.to_string(),
                _ => d.to_string(),
            };
            format!("{}\u{0}{}\u{0}{}", g("path", ""), g("offset", "1"), g("limit", "\u{221e}"))
        }
        "bash" => input
            .get("command")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string(),
        "edit" => format!(
            "{}\u{0}{}",
            input.get("path").and_then(Value::as_str).unwrap_or(""),
            js_stringify(input.get("edits").unwrap_or(&Value::String(String::new())))
        ),
        "write" => format!(
            "{}\u{0}{}",
            input.get("path").and_then(Value::as_str).unwrap_or(""),
            js_stringify(input.get("content").unwrap_or(&Value::String(String::new())))
        ),
        _ => {
            let empty = json!({});
            js_stringify(if input.is_null() { &empty } else { input })
        }
    };
    let mut h = Sha1::new();
    // name and norm fed separately — same digest as hashing the concatenation,
    // without building it. Hot path: one hash per toolCall.
    h.update(name.as_bytes());
    h.update(norm.as_bytes());
    let dig = h.finalize();
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(12);
    for b in dig.iter().take(6) {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0xf) as usize] as char);
    }
    out
}

/// Per-model spend over every assistant message with usage, before rid dedupe.
#[derive(Default)]
struct UsageAgg {
    turns: u64,
    input: i64,
    output: i64,
    reasoning: i64,
    cache_read: i64,
    cache_write: i64,
    cost: f64,
}

/// `--report usage`: per-model token profile, cost tail and prefix trend, over the
/// same extracts the JSONL stream carries. Replaces the Python walker that used to
/// parse ~110 MB of session JSONL to derive the same table.
fn report_usage(
    found: &[(PathBuf, String, u128)],
    parsed: &HashMap<String, (FileId, Value)>,
    store: &Store,
) -> Result<(), Box<dyn Error>> {
    let mut per_model: BTreeMap<String, UsageAgg> = BTreeMap::new();
    let mut sessions: Vec<(String, u64, f64)> = Vec::new();
    let mut prefix: Vec<(String, i64)> = Vec::new();

    for (path, _, _) in found {
        let key = path.to_string_lossy().to_string();
        let extract: Option<Value> = match parsed.get(&key) {
            Some((_, v)) => Some(v.clone()),
            None => store
                .files
                .get(&key)
                .and_then(|e| serde_json::from_slice::<Value>(store.extract(e)).ok()),
        };
        let Some(v) = extract else { continue };
        let Some(agg) = v.get("usage").and_then(Value::as_object) else { continue };
        if agg.is_empty() {
            continue;
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let ts: String = name.chars().take(16).collect::<String>().replace('T', " ");
        let mut turns = 0u64;
        let mut cost = 0.0f64;
        for (model, u) in agg {
            let a = per_model.entry(model.clone()).or_default();
            let n = |k: &str| u.get(k).and_then(Value::as_i64).unwrap_or(0);
            a.turns += u.get("turns").and_then(Value::as_u64).unwrap_or(0);
            a.input += n("input");
            a.output += n("output");
            a.reasoning += n("reasoning");
            a.cache_read += n("cacheRead");
            a.cache_write += n("cacheWrite");
            let c = u.get("costTotal").and_then(Value::as_f64).unwrap_or(0.0);
            a.cost += c;
            turns += u.get("turns").and_then(Value::as_u64).unwrap_or(0);
            cost += c;
        }
        if turns > 0 {
            sessions.push((ts.clone(), turns, (cost * 100.0).round() / 100.0));
            let first = v.get("firstTurnTokens").and_then(Value::as_i64).unwrap_or(0);
            prefix.push((ts, first));
        }
    }

    println!("{:<26}{:>6}{:>7}{:>7}{:>7}{:>7}{:>8}", "model", "turns", "in/t", "out/t", "rsn/t", "cache%", "cost$");
    let mut ranked: Vec<(&String, &UsageAgg)> = per_model.iter().collect();
    ranked.sort_by(|a, b| b.1.cost.total_cmp(&a.1.cost));
    for (model, a) in ranked {
        let t = a.turns.max(1) as i64;
        let cache_pct = a.cache_read as f64 / (a.input + a.cache_read).max(1) as f64 * 100.0;
        println!(
            "{:<26}{:>6}{:>7}{:>7}{:>7}{:>6.0}%{:>8.2}",
            model.chars().take(26).collect::<String>(),
            a.turns,
            a.input / t,
            a.output / t,
            a.reasoning / t,
            cache_pct,
            a.cost
        );
    }

    sessions.sort_by(|a, b| b.2.total_cmp(&a.2));
    println!("\nTop expensive sessions (the cost tail):");
    for (ts, turns, cost) in sessions.iter().take(5) {
        println!("  {ts}  {turns:>4} turns  ${cost}");
    }

    prefix.sort_by(|a, b| a.0.cmp(&b.0));
    println!("\nFirst-turn prompt size (prefix trend, last 8):");
    let start = prefix.len().saturating_sub(8);
    for (ts, first) in &prefix[start..] {
        println!("  {ts}  {first:>6} tok");
    }
    println!(
        "\nFlags: reasoning/output > 0.5 -> consider non-reasoning model; sessions > 200 turns -> prefer compaction/new session."
    );
    Ok(())
}

/// Parse one transcript into an extract Value. Tolerant: any line may fail.
// ---- lifecycle report (P8) ------------------------------------------------
//
// Per-turn ledger: what one turn paid, then what the next turn paid, so the
// redundancy BETWEEN turns is visible instead of inferred. Waste model, stated
// in the output so nothing is overclaimed: an avoidable round re-bills the whole
// prefix, so its cost is the session's mean prefix; prose output is counted at
// face value, because a tool-free essay is output nobody acts on. Per-turn
// `cacheRead` gives the observed floor, not an exact attribution.

/// A prose turn is output-heavy and tool-free — the essay tail this prices.
const PROSE_MIN_OUTPUT: i64 = 1_000;
/// Flagged rows printed per session.
const LIFECYCLE_ROWS: usize = 10;

#[derive(Default, Debug)]
struct TurnRow {
    idx: usize,
    ts: Option<String>,
    input: i64,
    cache_read: i64,
    cache_write: i64,
    output: i64,
    calls: u32,
    dups: u32,
    result_bytes: u64,
    prose: bool,
}

impl TurnRow {
    fn flags(&self) -> String {
        let mut f: Vec<&str> = Vec::new();
        if self.prose {
            f.push("prose");
        }
        if self.dups > 0 {
            f.push("dupCall");
        }
        f.join(",")
    }
}

#[derive(Default, Debug)]
struct Lifecycle {
    rows: Vec<TurnRow>,
    dup_calls: u32,
    resends: u32,
    probe_repeats: u32,
    prose_out: i64,
}

impl Lifecycle {
    fn mean_prefix(&self) -> i64 {
        if self.rows.is_empty() {
            return 0;
        }
        let total: i64 = self
            .rows
            .iter()
            .map(|r| r.input + r.cache_read + r.cache_write)
            .sum();
        total / self.rows.len() as i64
    }
    fn rounds(&self) -> u32 {
        self.dup_calls
    }
    fn est_tokens(&self) -> i64 {
        self.rounds() as i64 * self.mean_prefix() + self.prose_out
    }
    fn prose_turns(&self) -> u32 {
        self.rows.iter().filter(|r| r.prose).count() as u32
    }
}

fn is_edit_call(name: &str) -> bool {
    matches!(name, "piedit" | "edit")
}

fn ts_clock(ts: &Option<String>) -> String {
    match ts.as_deref() {
        Some(s) if s.len() >= 16 => s[11..16].to_string(),
        _ => String::new(),
    }
}

/// Pure detector core: one extract in, one priced ledger out. Kept free of I/O
/// so the case corpus can pin the waste model without a session directory.
fn lifecycle_of(v: &Value) -> Lifecycle {
    let mut lc = Lifecycle::default();
    let turns = match v.get("turns").and_then(Value::as_array) {
        Some(t) => t,
        None => return lc,
    };

    let mut result_bytes: HashMap<String, u64> = HashMap::new();
    let mut result_blocked: HashMap<String, bool> = HashMap::new();
    if let Some(rs) = v.get("results").and_then(Value::as_array) {
        for r in rs {
            let Some(id) = r.get("id").and_then(Value::as_str) else {
                continue;
            };
            if let Some(b) = r.get("bytes").and_then(Value::as_u64) {
                *result_bytes.entry(id.to_string()).or_insert(0) += b;
            }
            let blocked = r.get("err").and_then(Value::as_bool) == Some(true)
                && r.get("blk").and_then(Value::as_str).is_some();
            result_blocked.insert(id.to_string(), blocked);
        }
    }

    let mut by_rid: HashMap<String, usize> = HashMap::new();
    for (i, t) in turns.iter().enumerate() {
        let u = t.get("usage");
        let n = |k: &str| {
            u.and_then(|u| u.get(k))
                .and_then(Value::as_i64)
                .unwrap_or(0)
        };
        if let Some(rid) = t.get("rid").and_then(Value::as_str) {
            by_rid.insert(rid.to_string(), i);
        }
        lc.rows.push(TurnRow {
            idx: i,
            ts: t.get("ts").and_then(Value::as_str).map(String::from),
            input: n("input"),
            cache_read: n("cacheRead"),
            cache_write: n("cacheWrite"),
            output: n("output"),
            calls: 0,
            dups: 0,
            result_bytes: 0,
            prose: false,
        });
    }

    let mut seen: HashMap<(String, String), ()> = HashMap::new();
    let mut last_call: HashMap<(String, String), String> = HashMap::new();
    let mut probes: HashMap<(String, String), std::collections::HashSet<usize>> = HashMap::new();
    if let Some(calls) = v.get("calls").and_then(Value::as_array) {
        for c in calls {
            let name = c.get("name").and_then(Value::as_str).unwrap_or("");
            let ph = c.get("ph").and_then(Value::as_str).unwrap_or("");
            let rid = c.get("rid").and_then(Value::as_str).unwrap_or("");
            let target = c
                .get("path")
                .and_then(Value::as_str)
                .or_else(|| c.get("cmd").and_then(Value::as_str))
                .unwrap_or("");
            let slot = by_rid.get(rid).copied();
            let duplicate = seen
                .insert((name.to_string(), ph.to_string()), ())
                .is_some();
            let call_id = c.get("id").and_then(Value::as_str).unwrap_or("");
            let prior_id = last_call.insert((name.to_string(), ph.to_string()), call_id.to_string());
            if duplicate {
                lc.dup_calls += 1;
                // A resend is a duplicate edit whose earlier attempt was blocked:
                // only then is the second payload a re-bill of the same work.
                if is_edit_call(name)
                    && prior_id
                        .and_then(|id| result_blocked.get(&id).copied())
                        .unwrap_or(false)
                {
                    lc.resends += 1;
                }
            }
            if let Some(i) = slot {
                if !name.is_empty() && !target.is_empty() {
                    let set = probes
                        .entry((name.to_string(), target.to_string()))
                        .or_default();
                    if set.insert(i) && set.len() == 3 {
                        lc.probe_repeats += 1;
                    }
                }
                let extra = c
                    .get("id")
                    .and_then(Value::as_str)
                    .and_then(|id| result_bytes.get(id).copied())
                    .unwrap_or(0);
                let row = &mut lc.rows[i];
                row.calls += 1;
                row.result_bytes += extra;
                if duplicate {
                    row.dups += 1;
                }
            }
        }
    }

    for row in &mut lc.rows {
        if row.calls == 0 && row.output >= PROSE_MIN_OUTPUT {
            row.prose = true;
            lc.prose_out += row.output;
        }
    }
    lc
}

fn report_lifecycle(
    found: &[(PathBuf, String, u128)],
    parsed: &HashMap<String, (FileId, Value)>,
    store: &Store,
    only: Option<&str>,
) -> Result<(), Box<dyn Error>> {
    let mut grand_rounds = 0u32;
    let mut grand_tokens = 0i64;
    let mut sessions = 0usize;
    for (path, _, _) in found {
        let key = path.to_string_lossy().to_string();
        let extract: Option<Value> = match parsed.get(&key) {
            Some((_, v)) => Some(v.clone()),
            None => store
                .files
                .get(&key)
                .and_then(|e| serde_json::from_slice::<Value>(store.extract(e)).ok()),
        };
        let Some(v) = extract else { continue };
        let id = v.get("sessionId").and_then(Value::as_str).unwrap_or("");
        if let Some(want) = only {
            if !id.contains(want) {
                continue;
            }
        }
        let lc = lifecycle_of(&v);
        if lc.rows.is_empty() {
            continue;
        }
        sessions += 1;
        println!(
            "lifecycle: {id}  turns={}  mean_prefix={}  est={} tok",
            lc.rows.len(),
            lc.mean_prefix(),
            lc.est_tokens()
        );
        println!(
            "{:<4}{:<7}{:>7}{:>7}{:>7}{:>6}{:>7}  flags",
            "turn", "at", "in/t", "cacheR", "out/t", "calls", "rbytes"
        );
        let mut shown = 0usize;
        for r in lc.rows.iter().filter(|r| r.prose || r.dups > 0) {
            if shown >= LIFECYCLE_ROWS {
                break;
            }
            shown += 1;
            println!(
                "{:<4}{:<7}{:>7}{:>7}{:>7}{:>6}{:>7}  {}",
                r.idx,
                ts_clock(&r.ts),
                r.input,
                r.cache_read,
                r.output,
                r.calls,
                r.result_bytes,
                r.flags()
            );
        }
        println!(
            "  waste: dupCall={} resendAfterBlock={} probeRepeat={} proseOnly={} | rounds={} est={} tok",
            lc.dup_calls,
            lc.resends,
            lc.probe_repeats,
            lc.prose_turns(),
            lc.rounds(),
            lc.est_tokens()
        );
        grand_rounds += lc.rounds();
        grand_tokens += lc.est_tokens();
    }
    println!("total: sessions={sessions} rounds={grand_rounds} est={grand_tokens} tok");
    println!(
        "model: an avoidable round re-bills the mean prefix; prose output counted at face value; per-turn cacheRead is the observed floor, not an attribution"
    );
    Ok(())
}

fn extract_file(path: &Path, project_fallback: &str) -> Value {
    let f = match fs::File::open(path) {
        Ok(f) => f,
        Err(_) => return empty_extract(path, project_fallback),
    };
    let mut reader = io::BufReader::with_capacity(64 * 1024, f);
    let mut cwd: Option<String> = None;

    // turns: dedupe by rid, LAST occurrence wins (apiTurns parity); entries
    // without responseId never dedupe (JS Symbol per entry).
    let mut turns: Vec<(Option<String>, Value)> = Vec::new();
    let mut rid_seen: HashMap<String, usize> = HashMap::new();
    let mut calls: Vec<Value> = Vec::new();
    let mut call_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut results: Vec<Value> = Vec::new();
    let mut result_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut batch = 0u64;
    let mut compactions = 0u64;
    let mut skills: HashMap<String, u64> = HashMap::new();
    let mut uts: Vec<i64> = Vec::new(); // user-entry timestamps (ms) — classifyGap parity
    // Spend aggregates over EVERY assistant message with usage, computed before
    // the rid dedupe below. `turns` keeps one entry per responseId (apiTurns
    // parity), so a session that retried or streamed twice reports fewer turns
    // there than it actually paid for; audits need the full number.
    let mut usage_agg: BTreeMap<String, UsageAgg> = BTreeMap::new();
    let mut first_turn_tokens: Option<i64> = None;

    let mut line = String::new();
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => break,
            Ok(_) => {}
            Err(_) => break,
        }
        let t = line.trim();
        if t.is_empty() {
            continue;
        }
        let e: Value = match serde_json::from_str(t) {
            Ok(v) => v,
            Err(_) => continue,
        };
        // one map lookup and no per-line String allocation for the type test
        let ty = e.get("type").and_then(Value::as_str);
        if ty == Some("session") {
            if let Some(c) = e.get("cwd").and_then(Value::as_str) {
                cwd = Some(c.to_string());
            }
            continue;
        }
        if ty == Some("compaction") {
            compactions += 1;
            continue;
        }
        if ty != Some("message") {
            continue;
        }
        let msg = match e.get("message") {
            Some(m) => m,
            None => continue,
        };
        let role = msg.get("role").and_then(Value::as_str);
        if matches!(role, Some("assistant" | "user")) {
            batch += 1;
        }
        match role {
            Some("assistant") => {
                let usage = msg.get("usage");
                if usage.map(|u| !u.is_null()).unwrap_or(false) {
                    let rid = msg.get("responseId").and_then(Value::as_str).map(String::from);
                    let ts = iso_of(msg.get("timestamp").unwrap_or(&Value::Null));
                    let model = msg
                        .get("model")
                        .and_then(Value::as_str)
                        .map(String::from);
                    let agg = usage_agg
                        .entry(model.clone().unwrap_or_else(|| "?".to_string()))
                        .or_default();
                    let num = |k: &str| usage.and_then(|u| u.get(k)).and_then(Value::as_i64).unwrap_or(0);
                    agg.turns += 1;
                    agg.input += num("input");
                    agg.output += num("output");
                    agg.reasoning += num("reasoning");
                    agg.cache_read += num("cacheRead");
                    agg.cache_write += num("cacheWrite");
                    agg.cost += usage
                        .and_then(|u| u.get("cost"))
                        .and_then(|c| c.get("total"))
                        .and_then(Value::as_f64)
                        .unwrap_or(0.0);
                    if first_turn_tokens.is_none() {
                        first_turn_tokens = Some(num("totalTokens"));
                    }
                    let turn = json!({
                        "rid": rid,
                        "ts": ts,
                        "model": model,
                        "usage": usage,
                    });
                    match &turn["rid"] {
                        Value::String(r) => {
                            if let Some(i) = rid_seen.get(r) {
                                turns[*i] = (Some(r.clone()), turn);
                            } else {
                                rid_seen.insert(r.clone(), turns.len());
                                turns.push((Some(r.clone()), turn));
                            }
                        }
                        _ => turns.push((None, turn)),
                    }
                }
                if let Some(Value::Array(blocks)) = msg.get("content") {
                    let ts = iso_of(msg.get("timestamp").unwrap_or(&Value::Null));
                    let rid = msg.get("responseId").and_then(Value::as_str).map(String::from);
                    for b in blocks {
                        if b.get("type").and_then(Value::as_str) != Some("toolCall") {
                            continue;
                        }
                        let id = match b.get("id").and_then(Value::as_str) {
                            Some(i) => i.to_string(),
                            None => continue, // parity: no id → skipped
                        };
                        if !call_ids.insert(id.clone()) {
                            continue;
                        }
                        let name = b.get("name").and_then(Value::as_str).unwrap_or("?").to_string();
                        let empty = Value::Object(serde_json::Map::new());
                        let input = b.get("arguments").unwrap_or(&empty);
                        let ph = param_hash(&name, input);
                        let path_ = input.get("path").and_then(Value::as_str).map(String::from);
                        let cmd = input.get("command").and_then(Value::as_str).map(String::from);
                        calls.push(json!({
                            "id": id, "name": name, "ts": ts, "rid": rid,
                            "ph": ph, "path": path_, "cmd": cmd, "batch": batch,
                        }));
                    }
                }
            }
            Some("user") => {
                if let Some(ms) = ts_ms(msg.get("timestamp").unwrap_or(&Value::Null)) {
                    uts.push(ms);
                }
                // skill loads: user text starting `<skill name="…"`
                let text = match msg.get("content") {
                    Some(Value::String(s)) => Some(s.clone()),
                    Some(Value::Array(a)) => Some(
                        a.iter()
                            .filter_map(|b| b.get("text").and_then(Value::as_str))
                            .collect::<Vec<_>>()
                            .join(""),
                    ),
                    _ => None,
                };
                if let Some(t) = text {
                    if let Some(rest) = t.strip_prefix("<skill ") {
                        if let Some(q1) = rest.find("name=\"") {
                            let after = &rest[q1 + 6..];
                            if let Some(end) = after.find('"') {
                                *skills.entry(after[..end].to_string()).or_insert(0) += 1;
                            }
                        }
                    }
                }
            }
            Some("toolResult") => {
                let id = match msg.get("toolCallId").and_then(Value::as_str) {
                    Some(i) => i.to_string(),
                    None => continue,
                };
                if !result_ids.insert(id.clone()) {
                    continue;
                }
                let content = msg.get("content").unwrap_or(&Value::Null);
                let error = msg.get("isError") == Some(&Value::Bool(true));
                let mut rec = json!({
                    "id": id,
                    "ts": iso_of(msg.get("timestamp").unwrap_or(&Value::Null)),
                    "err": error,
                    "bytes": content_bytes(content),
                    "batch": batch,
                });
                audit::annotate(&mut rec, content, error);
                results.push(rec);
            }
            _ => {}
        }
    }

    // sort turns by tsMs stable (NaN → 0 parity: `tsMs(a) || 0`)
    turns.sort_by_key(|(_, t)| {
        t.get("ts")
            .and_then(Value::as_str)
            .and_then(|s| ts_ms(&Value::String(s.to_string())))
            .unwrap_or(0)
    });
    let turns_v: Vec<Value> = turns.into_iter().map(|(_, t)| t).collect();
    let mut skills_map: std::collections::BTreeMap<String, Value> = std::collections::BTreeMap::new();
    for (k, v) in skills {
        skills_map.insert(k, json!(v));
    }

    let mut usage_map = serde_json::Map::new();
    for (k, a) in &usage_agg {
        usage_map.insert(
            k.clone(),
            json!({
                "turns": a.turns, "input": a.input, "output": a.output,
                "reasoning": a.reasoning, "cacheRead": a.cache_read,
                "cacheWrite": a.cache_write, "costTotal": a.cost,
            }),
        );
    }

    json!({
        "v": 2,
        // discover.mjs parity: session id is filename-derived (uuid after
        // first '_'), never the header id — l1_findings keys on it.
        "sessionId": fallback_session_id(path),
        "project": cwd.unwrap_or_else(|| project_fallback.to_string()),
        "path": path.to_string_lossy(),
        "turns": turns_v,
        "calls": calls,
        "results": results,
        "compactions": compactions,
        "uts": uts,
        "skills": skills_map,
        "usage": usage_map,
        "firstTurnTokens": first_turn_tokens,
    })
}

fn empty_extract(path: &Path, project_fallback: &str) -> Value {
    json!({
        "v": 2,
        "sessionId": fallback_session_id(path),
        "project": project_fallback,
        "path": path.to_string_lossy(),
        "turns": [], "calls": [], "results": [],
        "compactions": 0, "skills": {}, "usage": {}, "firstTurnTokens": Value::Null,
    })
}

fn fallback_session_id(path: &Path) -> String {
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown");
    // filename: <ISO-ts>_<uuid> → session id is everything after first '_'
    match stem.find('_') {
        Some(i) => stem[i + 1..].to_string(),
        None => stem.to_string(),
    }
}

// ---------------------------------------------------------------- state

#[derive(Clone, Copy, PartialEq)]
struct FileId {
    size: u64,
    mtime_ns: i64,
}

fn stat_id(p: &Path) -> Option<FileId> {
    let md = fs::metadata(p).ok()?;
    let ns = md
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_nanos() as i64;
    Some(FileId { size: md.len(), mtime_ns: ns })
}

/// One cached session: (size, mtime_ns) freshness key plus the byte range of
/// its pre-serialized extract inside the store's data section. Warm runs copy
/// the range straight to output — no JSON parse or re-serialize of unchanged
/// sessions.
#[derive(Clone, Copy, Serialize, Deserialize)]
struct Entry {
    size: u64,
    mtime_ns: i64,
    off: u64,
    len: u64,
}

// State store: `MAGIC | version u32 | header_len u32 | header JSON | data`.
// Header = {key: Entry}; data = concatenated compact extract JSON. A single
// file keeps the header and its offsets atomic under one rename.
const STORE_MAGIC: [u8; 8] = *b"PIDXST02";
const STORE_VERSION: u32 = 5;
const STORE_PREFIX: usize = 16;

struct Store {
    bytes: Vec<u8>,
    data_off: usize,
    files: HashMap<String, Entry>,
}

impl Store {
    fn empty() -> Self {
        Store { bytes: Vec::new(), data_off: 0, files: HashMap::new() }
    }

    fn data_len(&self) -> usize {
        self.bytes.len().saturating_sub(self.data_off)
    }

    fn extract<'a>(&'a self, e: &Entry) -> &'a [u8] {
        let start = self.data_off + e.off as usize;
        let end = self.data_off + (e.off + e.len) as usize;
        &self.bytes[start..end]
    }
}

fn load_store(path: &Path) -> Store {
    let bytes = match fs::read(path) {
        Ok(b) => b,
        Err(_) => return Store::empty(),
    };
    if bytes.len() < STORE_PREFIX || bytes[..8] != STORE_MAGIC {
        return Store::empty(); // absent or pre-v2 JSON state → full reparse
    }
    let version = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);
    let header_len = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]) as usize;
    let data_off = STORE_PREFIX + header_len;
    if version != STORE_VERSION || bytes.len() < data_off {
        return Store::empty();
    }
    let files = match serde_json::from_slice(&bytes[STORE_PREFIX..data_off]) {
        Ok(f) => f,
        Err(_) => return Store::empty(),
    };
    Store { bytes, data_off, files }
}

fn save_store(path: &Path, files: &HashMap<String, Entry>, data: &[u8]) -> Result<(), Box<dyn Error>> {
    // Sorted keys: a HashMap's iteration order made two identical runs write
    // different store bytes, which rules out comparing stores or keying any
    // future cache on their content.
    let ordered: BTreeMap<&String, &Entry> = files.iter().collect();
    let header = serde_json::to_vec(&ordered)?;
    let dir = path.parent().map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."));
    fs::create_dir_all(&dir)?;
    let tmp = dir.join(format!(
        ".{}.tmp",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("pidx-state")
    ));
    // stream prefix + header + data: no whole-store buffer copy in memory
    let mut w = io::BufWriter::new(fs::File::create(&tmp)?);
    w.write_all(&STORE_MAGIC)?;
    w.write_all(&STORE_VERSION.to_le_bytes())?;
    w.write_all(&(header.len() as u32).to_le_bytes())?;
    w.write_all(&header)?;
    w.write_all(data)?;
    w.flush()?;
    drop(w);
    fs::rename(&tmp, path)?;
    Ok(())
}

// ---------------------------------------------------------------- walk

fn discover(sessions_dir: &Path, now_ms: u128) -> (Vec<(PathBuf, String, u128)>, Vec<String>) {
    let mut found = Vec::new();
    let mut excluded = Vec::new();
    let Ok(rd) = fs::read_dir(sessions_dir) else {
        return (found, excluded);
    };
    for proj in rd.flatten() {
        let ppath = proj.path();
        if !ppath.is_dir() {
            continue;
        }
        let pname = proj.file_name().to_string_lossy().to_string();
        let Ok(files) = fs::read_dir(&ppath) else { continue };
        for f in files.flatten() {
            let fpath = f.path();
            if fpath.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let Ok(md) = f.metadata() else { continue };
            let mtime = md
                .modified()
                .ok()
                .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let sid = fallback_session_id(&fpath);
            if now_ms.saturating_sub(mtime) < ACTIVE_SESSION_MS {
                excluded.push(sid);
                continue;
            }
            found.push((fpath, pname.clone(), mtime));
        }
    }
    found.sort_by_key(|e| std::cmp::Reverse(e.2)); // newest first (discover.mjs parity)
    (found, excluded)
}

// ---------------------------------------------------------------- main

/// Append one record to the extract stream, when a stream is open. A warm
/// no-op run emits exactly what the store already holds, so the caller may keep
/// the existing file untouched instead of rewriting it.
/// P6 (2026-11-01): `--max` truncates by recency, but a session written seconds
/// ago can still fall out of the slice when a burst of siblings shares a
/// timestamp — an audit then analyses the previous session and reports on it as
/// if it were the live one. A dropped session inside the live window is folded
/// back in, so the slice is `max` plus at most a handful of live ones.
const LIVE_WINDOW_MS: u128 = 600_000;

fn select_sessions(
    found: Vec<(PathBuf, String, u128)>,
    max: usize,
    now_ms: u128,
) -> Vec<(PathBuf, String, u128)> {
    if found.len() <= max {
        return found;
    }
    let mut kept: Vec<(PathBuf, String, u128)> = found.clone();
    kept.truncate(max);
    for s in found.into_iter().skip(max) {
        if now_ms.saturating_sub(s.2) <= LIVE_WINDOW_MS {
            kept.push(s);
        }
    }
    kept
}

fn emit_line(w: &mut Option<Box<dyn Write>>, bytes: &[u8]) -> io::Result<()> {
    if let Some(w) = w.as_mut() {
        w.write_all(bytes)?;
        w.write_all(b"\n")?;
    }
    Ok(())
}

/// Compare the expected bytes in bounded windows, without loading another
/// copy of the output or allocating a per-record buffer.
fn consume_matching(reader: &mut impl BufRead, mut expected: &[u8]) -> io::Result<bool> {
    while !expected.is_empty() {
        let actual = reader.fill_buf()?;
        let n = actual.len().min(expected.len());
        if n == 0 || actual[..n] != expected[..n] {
            return Ok(false);
        }
        reader.consume(n);
        expected = &expected[n..];
    }
    Ok(true)
}

fn output_matches_cache(
    path: &Path,
    found: &[(PathBuf, String, u128)],
    store: &Store,
) -> io::Result<bool> {
    let file = fs::File::open(path)?;
    let metadata = file.metadata()?;
    let expected_len = store.data_len() as u64 + found.len() as u64;
    if !metadata.is_file() || metadata.len() != expected_len {
        return Ok(false);
    }
    let mut reader = io::BufReader::with_capacity(256 * 1024, file);
    for (source, _, _) in found {
        let key = source.to_string_lossy();
        let Some(entry) = store.files.get(key.as_ref()) else { return Ok(false) };
        if !consume_matching(&mut reader, store.extract(entry))?
            || !consume_matching(&mut reader, b"\n")?
        {
            return Ok(false);
        }
    }
    Ok(reader.fill_buf()?.is_empty())
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = env::args().skip(1);
    let mut sessions_dir = dirs_sessions_default();
    let mut state_path: Option<PathBuf> = None;
    let mut out_path: Option<PathBuf> = None;
    let mut max: usize = usize::MAX;
    let mut force = false;
    let mut report: Option<String> = None;
    let mut session: Option<String> = None;
    while let Some(a) = args.next() {
        match a.as_str() {
            "--sessions-dir" => sessions_dir = PathBuf::from(args.next().ok_err("--sessions-dir needs a value")?),
            "--state" => state_path = Some(PathBuf::from(args.next().ok_err("--state needs a value")?)),
            "--out" => out_path = Some(PathBuf::from(args.next().ok_err("--out needs a value")?)),
            "--max" => max = args.next().ok_err("--max needs a value")?.parse()?,
            "--force" => force = true,
            "--report" => report = Some(args.next().ok_err("--report needs a value")?),
            "--session" => session = Some(args.next().ok_err("--session needs a value")?),
            "--help" | "-h" => {
                println!("usage: pidx [--sessions-dir DIR] [--state PATH] [--out PATH] [--max N] [--session ID] [--force] [--report usage|lifecycle|audit]");
                return Ok(());
            }
            other => return Err(format!("unknown arg: {other}").into()),
        }
    }
    let workflow_audit = report.as_deref() == Some("audit");
    let state_path = state_path.unwrap_or_else(|| {
        let path = dirs_state_default();
        if workflow_audit { path.with_file_name("pidx-audit-state.bin") } else { path }
    });
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let t0 = std::time::Instant::now();

    let store = load_store(&state_path);

    let (mut found, excluded) = discover(&sessions_dir, now_ms);
    let found = if workflow_audit {
        if let Some(id) = &session {
            found.retain(|(path, _, _)| fallback_session_id(path) == *id);
        }
        const DEFAULT_AUDIT_SESSIONS: usize = 100;
        found.truncate(if max == usize::MAX { DEFAULT_AUDIT_SESSIONS } else { max });
        found
    } else {
        select_sessions(found, max, now_ms)
    };

    // classify: reuse (fresh cache range) vs parse
    let mut to_parse: Vec<(String, PathBuf, String, FileId)> = Vec::new();
    let mut reused = 0usize;
    for (path, proj, _) in &found {
        let key = path.to_string_lossy().to_string();
        let id = stat_id(path);
        let cached = if force { None } else { store.files.get(&key).copied() };
        let fresh = id.zip(cached).filter(|(fid, e)| {
            e.size == fid.size
                && e.mtime_ns == fid.mtime_ns
                && (e.off + e.len) as usize <= store.data_len()
        });
        match fresh {
            Some(_) => reused += 1,
            None => to_parse.push((
                key.clone(),
                path.clone(),
                proj.clone(),
                id.unwrap_or(FileId { size: 0, mtime_ns: 0 }),
            )),
        }
    }

    // parse changed files on N threads; without a report request the extract
    // is also serialized on the worker (parallel), so the main thread only
    // appends bytes and writes files
    let want_values = report.is_some() && !workflow_audit;
    let chunks = split_chunks(to_parse, std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4));
    let mut parsed: Vec<(String, FileId, Option<Value>, Vec<u8>)> = Vec::new();
    std::thread::scope(|scope| {
        let handles: Vec<_> = chunks
            .into_iter()
            .map(|chunk| {
                scope.spawn(move || {
                    chunk
                        .into_iter()
                        .map(|(key, path, proj, id)| {
                            let v = extract_file(&path, &proj);
                            let bytes = if want_values {
                                Vec::new()
                            } else {
                                // Value -> compact JSON is infallible in practice
                                serde_json::to_vec(&v).unwrap_or_default()
                            };
                            (key, id, if want_values { Some(v) } else { None }, bytes)
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        for h in handles {
            parsed.extend(h.join().unwrap_or_default());
        }
    });
    let mut parsed_map: HashMap<String, (FileId, Value)> = HashMap::new();
    let mut bytes_map: HashMap<String, (FileId, Vec<u8>)> = HashMap::new();
    for (k, i, v, b) in parsed {
        match v {
            Some(v) => {
                parsed_map.insert(k, (i, v));
            }
            None => {
                bytes_map.insert(k, (i, b));
            }
        }
    }

    // Analysis reports read the same extracts and print a summary instead of the
    // JSONL stream, so the skill scripts that used to re-walk every session file
    // become one call into this binary.
    if let Some(which) = report.filter(|_| !workflow_audit) {
        match which.as_str() {
            "usage" => report_usage(&found, &parsed_map, &store)?,
            "lifecycle" => report_lifecycle(&found, &parsed_map, &store, session.as_deref())?,
            other => return Err(format!("unknown report: {other}").into()),
        }
        return Ok(());
    }

    // When every found session is fresh and the store holds no extra keys, the
    // stored data is already exactly what we emit — skip rebuilding and rewriting.
    let needs_write = !bytes_map.is_empty() || reused != found.len() || store.files.len() != found.len();

    // A different or edited output can have the same length. On a warm
    // file-output run, skip writing only when the bytes match in emit order.
    let out_is_current = !workflow_audit
        && !needs_write
        && out_path.as_deref().is_some_and(|p| {
            output_matches_cache(p, &found, &store).unwrap_or(false)
        });
    let mut out_writer: Option<Box<dyn Write>> = if workflow_audit || out_is_current {
        None
    } else {
        Some(match &out_path {
            Some(p) => Box::new(io::BufWriter::with_capacity(256 * 1024, fs::File::create(p)?)),
            None => Box::new(io::BufWriter::new(io::stdout().lock())),
        })
    };
    // data section for the rewritten store; left empty on a no-op warm run
    let mut new_data: Vec<u8> = if needs_write {
        Vec::with_capacity(store.data_len())
    } else {
        Vec::new()
    };
    let mut new_files: HashMap<String, Entry> = HashMap::with_capacity(found.len());
    let mut emitted = 0usize;
    let mut audit = audit::Report::default();
    for (path, _, _) in &found {
        let key = path.to_string_lossy().to_string();
        if workflow_audit {
            let bytes = bytes_map.get(&key).map(|(_, bytes)| bytes.as_slice())
                .or_else(|| store.files.get(&key).map(|entry| store.extract(entry)))
                .ok_or("missing audit extract")?;
            audit.observe(&serde_json::from_slice(bytes)?);
        }
        if let Some((fid, bytes)) = bytes_map.get(&key) {
            // serialized once on the parse threads; same bytes go to output and store
            let off = new_data.len() as u64;
            new_data.extend_from_slice(bytes);
            let len = new_data.len() as u64 - off;
            emit_line(&mut out_writer, bytes)?;
            new_files.insert(key, Entry { size: fid.size, mtime_ns: fid.mtime_ns, off, len });
            emitted += 1;
        } else if let Some(e) = store.files.get(&key).copied() {
            let bytes = store.extract(&e);
            emit_line(&mut out_writer, bytes)?;
            if needs_write {
                let off = new_data.len() as u64;
                new_data.extend_from_slice(bytes);
                let len = new_data.len() as u64 - off;
                new_files.insert(key, Entry { size: e.size, mtime_ns: e.mtime_ns, off, len });
            }
            emitted += 1;
        }
    }
    if let Some(w) = out_writer.as_mut() {
        w.flush()?;
    }

    // persist store atomically (single file → header offsets stay consistent)
    if needs_write {
        save_store(&state_path, &new_files, &new_data)?;
    }

    if workflow_audit {
        println!("{}", serde_json::to_string(&audit)?);
    }
    let summary = json!({
        "sessions": emitted,
        "parsed": emitted - reused,
        "reused": reused,
        "excludedActive": excluded.len(),
        "elapsedMs": t0.elapsed().as_millis() as u64,
    });
    eprintln!("{summary}");
    let _ = io::stderr().flush();
    Ok(())
}

trait OkErr {
    fn ok_err(self, msg: &str) -> Result<String, Box<dyn Error>>;
}
impl OkErr for Option<String> {
    fn ok_err(self, msg: &str) -> Result<String, Box<dyn Error>> {
        self.ok_or_else(|| -> Box<dyn Error> { msg.to_string().into() })
    }
}

fn split_chunks<T>(v: Vec<T>, n: usize) -> Vec<Vec<T>> {
    if v.is_empty() {
        return vec![];
    }
    let n = n.max(1);
    let mut out: Vec<Vec<T>> = (0..n).map(|_| Vec::new()).collect();
    for (i, item) in v.into_iter().enumerate() {
        out[i % n].push(item);
    }
    out.retain(|c| !c.is_empty());
    out
}

fn dirs_sessions_default() -> PathBuf {
    if let Ok(p) = env::var("PI_SESSIONS_DIR") {
        return PathBuf::from(p);
    }
    let home = env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".pi").join("agent").join("sessions")
}

fn dirs_state_default() -> PathBuf {
    if let Ok(p) = env::var("PIDX_STATE") {
        return PathBuf::from(p);
    }
    let home = env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".pi").join("agent").join(".cache").join("pidx-state.json")
}

#[cfg(test)]
mod lifecycle_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn iso_timestamp_preserves_precision_and_supported_offset_forms() {
        let epoch = 1_735_689_600_000;
        for (raw, delta) in [
            ("2025-01-01", 0),
            ("2025-01-01T00:00Z", 0),
            ("2025-01-01T00:00:00.1Z", 100),
            ("2025-01-01T00:00:00.12Z", 120),
            ("2025-01-01T00:00:00.123456Z", 123),
            ("2025-01-01T00:00:00.Z", 0),
            ("2025-01-01T06:00:00.123+06:00", 123),
            ("2024-12-31T21:30:00.123-0230", 123),
        ] {
            assert_eq!(parse_iso_ms(raw), Some(epoch + delta), "{raw}");
        }
        for raw in ["2025-01-01T0x:00:00Z", "2025-01-01T00:00:00+0x:00"] {
            assert_eq!(parse_iso_ms(raw), None, "{raw}");
        }
    }

    /// Three tool turns, a duplicate piread, a duplicate piedit, three windows of
    /// one target, and one tool-free essay turn.
    fn extract() -> Value {
        json!({
            "sessionId": "s1",
            "turns": [
                {"rid":"r1","ts":"2026-01-01T10:00:00Z","usage":{"input":10,"cacheRead":100,"cacheWrite":0,"output":50}},
                {"rid":"r2","ts":"2026-01-01T10:01:00Z","usage":{"input":10,"cacheRead":100,"cacheWrite":0,"output":80}},
                {"rid":"r3","ts":"2026-01-01T10:02:00Z","usage":{"input":10,"cacheRead":100,"cacheWrite":0,"output":90}},
                {"rid":"r4","ts":"2026-01-01T10:03:00Z","usage":{"input":10,"cacheRead":100,"cacheWrite":0,"output":5000}}
            ],
            "calls": [
                {"id":"c1","name":"piread","ts":"a","rid":"r1","ph":"h1","path":"a.ts","cmd":null},
                {"id":"c2","name":"piread","ts":"b","rid":"r2","ph":"h1","path":"a.ts","cmd":null},
                {"id":"c3","name":"piedit","ts":"c","rid":"r2","ph":"h9","path":"a.ts","cmd":null},
                {"id":"c4","name":"piedit","ts":"d","rid":"r3","ph":"h9","path":"a.ts","cmd":null},
                {"id":"c5","name":"rg","ts":"e","rid":"r1","ph":"h2","path":null,"cmd":"rg x b.ts"},
                {"id":"c6","name":"rg","ts":"f","rid":"r2","ph":"h3","path":null,"cmd":"rg x b.ts"},
                {"id":"c7","name":"rg","ts":"g","rid":"r3","ph":"h4","path":null,"cmd":"rg x b.ts"}
            ],
            "results": [
                {"id":"c1","bytes":500}, {"id":"c2","bytes":500},
                {"id":"c3","bytes":80,"err":true,"blk":"anchor"}, {"id":"c4","bytes":80,"err":false}
            ]
        })
    }

    #[test]
    fn prices_duplicate_calls_as_prefix_rounds() {
        let lc = lifecycle_of(&extract());
        assert_eq!(lc.rows.len(), 4);
        assert_eq!(lc.dup_calls, 2, "one repeated piread, one repeated piedit");
        assert_eq!(lc.resends, 1, "the repeated edit is a resend");
        assert_eq!(lc.mean_prefix(), 110);
    }

    #[test]
    fn counts_a_tool_free_essay_turn_as_prose() {
        let lc = lifecycle_of(&extract());
        assert_eq!(lc.prose_turns(), 1);
        assert_eq!(lc.prose_out, 5000);
        assert!(lc.rows[3].prose, "the 5000-token turn is the essay");
    }

    #[test]
    fn prices_waste_as_rounds_times_prefix_plus_prose() {
        let lc = lifecycle_of(&extract());
        assert_eq!(lc.est_tokens(), 2 * 110 + 5000);
    }

    #[test]
    fn flags_three_windows_of_one_target_once() {
        let lc = lifecycle_of(&extract());
        assert_eq!(lc.probe_repeats, 1, "rg on b.ts in three turns");
    }

    #[test]
    fn a_duplicate_edit_after_success_is_not_a_resend() {
        let v = json!({
            "turns": [{"rid":"r1","ts":"2026-01-01T10:00:00Z","usage":{"input":1,"cacheRead":1,"cacheWrite":0,"output":1}}],
            "calls": [
                {"id":"c1","name":"piedit","ts":"a","rid":"r1","ph":"h1","path":"a.ts","cmd":null},
                {"id":"c2","name":"piedit","ts":"b","rid":"r1","ph":"h1","path":"a.ts","cmd":null}
            ],
            "results": [{"id":"c1","bytes":10,"err":false}]
        });
        let lc = lifecycle_of(&v);
        assert_eq!(lc.dup_calls, 1);
        assert_eq!(lc.resends, 0, "the earlier attempt was not blocked");
    }

    #[test]
    fn empty_extract_is_not_an_error() {
        let lc = lifecycle_of(&json!({}));
        assert!(lc.rows.is_empty());
        assert_eq!(lc.est_tokens(), 0);
    }

    #[test]
    fn select_sessions_folds_a_live_session_back_in() {
        let found = vec![
            (PathBuf::from("a"), "p".to_string(), 9_000u128),
            (PathBuf::from("b"), "p".to_string(), 8_000u128),
            (PathBuf::from("live"), "p".to_string(), 9_900u128),
        ];
        assert_eq!(select_sessions(found, 2, 10_000).len(), 3);
    }

    #[test]
    fn select_sessions_drops_old_sessions_beyond_max() {
        let found = vec![
            (PathBuf::from("a"), "p".to_string(), 1_000u128),
            (PathBuf::from("b"), "p".to_string(), 900u128),
            (PathBuf::from("c"), "p".to_string(), 800u128),
        ];
        assert_eq!(select_sessions(found, 2, 10_000_000).len(), 2);
    }
}
