//! Bounded streaming output accumulator — port of `OutputAccumulator`.
//!
//! Keeps only a decoded tail in memory (`maxBytes * 2` rolling window, as the
//! oracle does), spills the full raw stream to a temp file the moment the
//! output can no longer fit, and produces the display snapshot + truncation.

use std::collections::VecDeque;
use std::fs::File;
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::truncate::{js_byte_length, truncate_string_to_bytes_from_start, truncate_tail, Truncation};

/// Streaming UTF-8 decoder — the port of `TextDecoder` with `{stream: true}`.
///
/// A multi-byte character can straddle two `read()` chunks, because a pipe
/// delivers whatever bytes are ready. The oracle's streaming decoder buffers the
/// incomplete trailing sequence until the next chunk, so the character decodes
/// once; a per-chunk `from_utf8_lossy` instead emitted a replacement character
/// per half of the character and corrupted the output. That was the largest
/// parity gap in the accumulator.
#[derive(Default)]
struct Utf8Stream {
    pending: [u8; 4],
    pending_len: usize,
}

impl Utf8Stream {
    fn is_clean(&self) -> bool {
        self.pending_len == 0
    }

    /// Append decoded text for `data`, buffering an incomplete trailing
    /// sequence (if any) for the next chunk.
    fn decode_into(&mut self, mut data: &[u8], out: &mut String) {
        // Loop, because the combined `pending + data` head can ITSELF end on
        // a fresh lead byte whose character is still incomplete: the bytes
        // were consumed out of `data`, so the stash must re-enter the
        // combination with the remainder. Decoding the remainder standalone
        // (the old shape) orphaned that lead byte, emitted a spurious
        // replacement, and broke one-shot-lossy parity exactly at chunk
        // boundaries that split characters.
        while self.pending_len > 0 && !data.is_empty() {
            // A UTF-8 character is at most 4 bytes, so at most three leading
            // bytes of `data` are needed to complete the pending sequence.
            let needed = 4 - self.pending_len;
            let take = data.len().min(needed);
            let head_len = self.pending_len + take;
            let mut head = [0u8; 4];
            head[..self.pending_len].copy_from_slice(&self.pending[..self.pending_len]);
            head[self.pending_len..head_len].copy_from_slice(&data[..take]);
            self.pending_len = 0;
            self.decode_slice(&head[..head_len], out);
            data = &data[take..];
        }
        if !data.is_empty() {
            self.decode_slice(data, out);
        }
    }

    fn decode_slice(&mut self, bytes: &[u8], out: &mut String) {
        let mut rest = bytes;
        loop {
            match std::str::from_utf8(rest) {
                Ok(text) => {
                    out.push_str(text);
                    return;
                }
                Err(err) => {
                    // Everything before `valid_up_to` is known-good UTF-8.
                    out.push_str(std::str::from_utf8(&rest[..err.valid_up_to()]).unwrap_or(""));
                    match err.error_len() {
                        Some(len) => {
                            out.push(char::REPLACEMENT_CHARACTER);
                            rest = &rest[err.valid_up_to() + len..];
                        }
                        None => {
                            let leftover = &rest[err.valid_up_to()..];
                            debug_assert!(leftover.len() <= self.pending.len());
                            self.pending[..leftover.len()].copy_from_slice(leftover);
                            self.pending_len = leftover.len();
                            return;
                        }
                    }
                }
            }
        }
    }

    /// Flush an unfinished sequence as a single replacement character, matching
    /// `TextDecoder.decode()` at end of stream.
    fn finish_into(&mut self, out: &mut String) {
        if self.pending_len > 0 {
            out.push(char::REPLACEMENT_CHARACTER);
            self.pending_len = 0;
        }
    }
}

/// Built-in defaults (`dist/core/tools/truncate.js`).
pub const DEFAULT_MAX_LINES: usize = 2000;
pub const DEFAULT_MAX_BYTES: usize = 50 * 1024;

/// Snapshot handed to the renderer: display text + truncation + spill path.
pub struct Snapshot {
    pub content: String,
    pub truncation: Truncation,
    pub full_output_path: Option<PathBuf>,
}

/// The finished output stream, unmaterialized: the in-memory raw buffer while
/// it stayed under the spill threshold, else the spill file holding every raw
/// byte. Consumers that only need budget-bounded windows (Tier-1 compression,
/// the capped structured output) read windows straight off the file instead
/// of copying the stream into memory.
pub enum FullStream {
    Memory(Vec<u8>),
    Spill { path: PathBuf, len: usize },
}

/// Keep one complete, actionable stderr line without copying stderr or rereading a spill.
#[derive(Default)]
struct StderrDiagnostic {
    pending: Vec<u8>,
    oversized: bool,
    first: Option<String>,
}

impl StderrDiagnostic {
    const MAX_LINE_BYTES: usize = 384;

    fn append(&mut self, chunk: &[u8]) {
        if self.first.is_some() {
            return;
        }
        for part in chunk.split_inclusive(|&byte| byte == b'\n') {
            let line_end = part.ends_with(b"\n");
            let segment = if line_end { &part[..part.len() - 1] } else { part };
            if !self.oversized {
                if segment.len() <= Self::MAX_LINE_BYTES - self.pending.len() {
                    self.pending.extend_from_slice(segment);
                } else {
                    self.pending.clear();
                    self.oversized = true;
                }
            }
            if line_end {
                self.finish_line();
                if self.first.is_some() {
                    break;
                }
            }
        }
    }

    fn finish_line(&mut self) {
        if !self.oversized && self.first.is_none()
            && let Ok(line) = std::str::from_utf8(&self.pending)
        {
            let line = if line.contains('\x1b') {
                std::borrow::Cow::Owned(crate::compress::strip_ansi(line))
            } else {
                std::borrow::Cow::Borrowed(line)
            };
            let line = line.trim();
            if crate::compress::is_explicit_stderr_diagnostic(line)
                && !line.chars().any(|ch| ch.is_control() && ch != '\t')
            {
                self.first = Some(line.to_owned());
            }
        }
        self.pending.clear();
        self.oversized = false;
    }
}

/// Incremental accumulator over raw stdout/stderr chunks.
pub struct OutputAccumulator {
    max_lines: usize,
    max_bytes: usize,
    max_rolling_bytes: usize,
    temp_file_prefix: String,
    tail: String,
    tail_starts_at_line_boundary: bool,
    /// Absolute decoded-byte offset of the start of the tail allocation.
    tail_offset: usize,
    /// First live byte in the rolling-tail allocation.
    tail_start: usize,
    total_raw_bytes: usize,
    total_decoded_bytes: usize,
    total_decoded_chars: usize,
    completed_lines: usize,
    total_lines: usize,
    current_line_bytes: usize,
    has_open_line: bool,
    finished: bool,
    decoder: Utf8Stream,
    stderr_diagnostic: StderrDiagnostic,
    temp_file_path: Option<PathBuf>,
    temp_writer: Option<BufWriter<File>>,
    /// Raw bytes kept only while a spill file may still be needed. Held as one
    /// contiguous buffer: the previous `Vec<Vec<u8>>` shape made
    /// `read_full_output` concatenate every chunk into a second full copy.
    raw: Vec<u8>,
    /// Byte offset in `tail` where each of the last complete lines starts —
    /// the line half of the streaming compaction window. Bounded to
    /// `max_lines + 1` entries so snapshots never re-split the whole tail.
    tail_line_starts: VecDeque<usize>,
}

impl OutputAccumulator {
    #[must_use]
    pub fn new(temp_file_prefix: &str) -> Self {
        let max_lines = DEFAULT_MAX_LINES;
        let max_bytes = DEFAULT_MAX_BYTES;
        Self {
            max_lines,
            max_bytes,
            max_rolling_bytes: (max_bytes * 2).max(1),
            temp_file_prefix: temp_file_prefix.to_string(),
            tail: String::new(),
            tail_starts_at_line_boundary: true,
            tail_offset: 0,
            tail_start: 0,
            total_raw_bytes: 0,
            total_decoded_bytes: 0,
            total_decoded_chars: 0,
            completed_lines: 0,
            total_lines: 0,
            current_line_bytes: 0,
            has_open_line: false,
            finished: false,
            decoder: Utf8Stream::default(),
            stderr_diagnostic: StderrDiagnostic::default(),
            temp_file_path: None,
            temp_writer: None,
            raw: Vec::new(),
            tail_line_starts: VecDeque::new(),
        }
    }

    /// Feed one raw chunk. UTF-8 is decoded with a streaming decoder, so a
    /// character split across two chunks decodes once instead of producing a
    /// replacement character per half (oracle parity).
    pub fn append(&mut self, data: &[u8]) {
        let previous_raw_bytes = self.total_raw_bytes;
        self.total_raw_bytes += data.len();
        // Fast path: nothing pending and the chunk is valid UTF-8 (the common
        // case), so decode in place with no temporary allocation.
        if self.decoder.is_clean()
            && let Ok(text) = std::str::from_utf8(data)
        {
            self.append_decoded_text(text);
        } else {
            let mut decoded = String::with_capacity(data.len() + 4);
            self.decoder.decode_into(data, &mut decoded);
            self.append_decoded_text(&decoded);
        }

        if self.temp_writer.is_some() || self.should_use_temp_file() {
            self.ensure_temp_file(previous_raw_bytes);
            if let Some(writer) = self.temp_writer.as_mut()
                && writer.write_all(data).is_err()
            {
                self.discard_spill();
            }
        } else if !data.is_empty() {
            self.raw.extend_from_slice(data);
        }
    }

    /// Retain stderr provenance separately while leaving the merged bytes intact.
    pub fn append_stderr(&mut self, data: &[u8]) {
        self.stderr_diagnostic.append(data);
        self.append(data);
    }

    pub fn stderr_diagnostic(&self) -> Option<&str> {
        self.stderr_diagnostic.first.as_deref()
    }

    /// Flush and close the spill writer.
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        self.stderr_diagnostic.finish_line();
        // Flush any half-decoded character at end of stream, as the oracle's
        // streaming decoder does in `finish()`.
        let mut flushed = String::new();
        self.decoder.finish_into(&mut flushed);
        if !flushed.is_empty() {
            self.append_decoded_text(&flushed);
        }
        if self.should_use_temp_file() {
            self.ensure_temp_file(self.total_raw_bytes);
        }
        if let Some(mut writer) = self.temp_writer.take()
            && writer.flush().is_err()
        {
            self.discard_spill();
        }
    }

    /// Display snapshot: truncated tail, truncation metadata, spill path.
    pub fn snapshot(&mut self, persist_if_truncated: bool) -> Snapshot {
        let text = self.snapshot_text();
        let mut truncation = truncate_tail(&text, self.max_lines, self.max_bytes);
        let truncated =
            self.total_lines > self.max_lines || self.total_decoded_bytes > self.max_bytes;
        truncation.truncated = truncated;
        truncation.truncated_by = if truncated {
            truncation.truncated_by.or(Some(if self.total_decoded_bytes > self.max_bytes {
                "bytes"
            } else {
                "lines"
            }))
        } else {
            None
        };
        truncation.total_lines = self.total_lines;
        truncation.total_bytes = self.total_decoded_bytes;
        truncation.max_lines = self.max_lines;
        truncation.max_bytes = self.max_bytes;

        if persist_if_truncated && truncation.truncated {
            self.ensure_temp_file(self.total_raw_bytes);
        }

        Snapshot {
            content: truncation.content.clone(),
            truncation,
            full_output_path: self.temp_file_path.clone(),
        }
    }

    /// Tail-window snapshot computed directly over an already-materialized
    /// stream — byte-identical to `append(full)` + `finish()` +
    /// `snapshot(false)` on a scratch accumulator, minus the full-stream spill
    /// that copy would write (and its caller would delete unread). Same rolling
    /// window, same counters, same `truncate_tail`; `full_output_path` is
    /// supplied by the caller so the display note names the ORIGINAL spill,
    /// not the scratch copy the shadow path deleted right after rendering it.
    #[must_use]
    pub fn window_snapshot(full: &str, full_output_path: Option<PathBuf>) -> Snapshot {
        let max_lines = DEFAULT_MAX_LINES;
        let max_bytes = DEFAULT_MAX_BYTES;
        // Counters over the complete stream: one newline scan, no line Vec.
        let mut total_lines = full.matches('\n').count();
        if !full.is_empty() && !full.ends_with('\n') {
            total_lines += 1;
        }
        let total_bytes = full.len();

        // Rolling window = trim_tail_bytes + trim_tail_lines + snapshot_text:
        // the last `max_bytes * 2` bytes, char-aligned, cut forward past any
        // partial first line. truncate_tail only reads the last max_lines /
        // max_bytes of its input, so skipping the separate line-count trim
        // yields the identical truncation.
        let window_bytes = max_bytes * 2;
        let bytes = full.as_bytes();
        let mut start = bytes.len().saturating_sub(window_bytes);
        while start < bytes.len() && (bytes[start] & 0xc0) == 0x80 {
            start += 1;
        }
        let mut window = &full[start..];
        if start > 0 && bytes[start - 1] != b'\n'
            && let Some(idx) = window.find('\n')
        {
            window = &window[idx + 1..];
        }

        let mut truncation = truncate_tail(window, max_lines, max_bytes);
        let truncated = total_lines > max_lines || total_bytes > max_bytes;
        truncation.truncated = truncated;
        truncation.truncated_by = if truncated {
            truncation.truncated_by.or(Some(if total_bytes > max_bytes {
                "bytes"
            } else {
                "lines"
            }))
        } else {
            None
        };
        truncation.total_lines = total_lines;
        truncation.total_bytes = total_bytes;
        truncation.max_lines = max_lines;
        truncation.max_bytes = max_bytes;

        Snapshot {
            content: truncation.content.clone(),
            truncation,
            full_output_path,
        }
    }

    /// Bytes on the currently open (last, newline-free) line — the oracle's
    /// `getLastLineBytes()`, used by the partial-last-line note.
    #[must_use]
    pub fn last_line_bytes(&self) -> usize {
        self.current_line_bytes
    }

    /// Characters in the decoded stream — equal to
    /// `into_full_text().chars().count()`, because the streaming decoder and
    /// the one-shot lossy decode agree byte-for-byte (pinned by the
    /// characterization tests). Lets the compression metadata quote the
    /// original size without materializing the stream.
    #[must_use]
    pub fn total_chars(&self) -> usize {
        self.total_decoded_chars
    }

    /// The path of the spill file holding the full stream, if one exists. Does
    /// not create a spill (unlike `snapshot(true)`).
    #[must_use]
    pub fn temp_output_path(&self) -> Option<PathBuf> {
        self.temp_file_path.clone()
    }

    /// Consume the accumulator into the complete, uncapped output — the one
    /// materialization both the Tier-1 compression pre-pass and the capped
    /// structured output (`cap_full_output`) are derived from. The spill file
    /// is read exactly once; the in-memory raw buffer is moved (zero-copy on
    /// the common valid-UTF-8 case).
    #[must_use]
    pub fn into_full_text(mut self) -> String {
        if let Some(path) = self.temp_file_path.take() {
            return match std::fs::read(path) {
                Ok(bytes) => from_utf8_owned(bytes),
                Err(_) => String::new(),
            };
        }
        from_utf8_owned(std::mem::take(&mut self.raw))
    }

    /// Consume the accumulator into the finished stream without ever
    /// materializing the full text: the raw buffer moves out while it stayed
    /// under the spill threshold, else the spill path and byte length are
    /// handed over for windowed reads. `Spill.len` is `total_raw_bytes`, the
    /// exact number of bytes written to the file.
    #[must_use]
    pub fn into_stream(mut self) -> FullStream {
        self.finish();
        if let Some(path) = self.temp_file_path.take() {
            return FullStream::Spill {
                path,
                len: self.total_raw_bytes,
            };
        }
        FullStream::Memory(std::mem::take(&mut self.raw))
    }

    /// Whether the raw stream survived in memory or in a complete spill.
    pub fn has_full_stream(&self) -> bool {
        self.temp_file_path.is_some() || self.raw.len() == self.total_raw_bytes
    }

    fn append_decoded_text(&mut self, text: &str) {
        if text.is_empty() {
            return;
        }
        let bytes = js_byte_length(text);
        self.total_decoded_bytes += bytes;
        self.total_decoded_chars += text.chars().count();
        let tail_base = self.tail_offset + self.tail.len();
        self.tail.push_str(text);
        // One pass: this loop already visits every newline, so counting here is
        // free. A separate `matches('\n').count()` re-scanned the chunk, on top
        // of the `rfind` below.
        let mut newlines = 0usize;
        for (idx, _) in text.match_indices('\n') {
            self.tail_line_starts.push_back(tail_base + idx + 1);
            newlines += 1;
        }
        if self.tail.len() - self.tail_start > self.max_rolling_bytes * 2
            || self.tail_line_starts.len() > self.max_lines + 2
        {
            self.trim_tail();
        }

        if newlines == 0 {
            self.current_line_bytes += bytes;
            self.has_open_line = true;
        } else {
            self.completed_lines += newlines;
            let tail = match text.rfind('\n') {
                Some(idx) => &text[idx + 1..],
                None => text,
            };
            self.current_line_bytes = js_byte_length(tail);
            self.has_open_line = !tail.is_empty();
        }
        self.total_lines = self.completed_lines + usize::from(self.has_open_line);
    }

    fn trim_tail(&mut self) {
        self.trim_tail_bytes();
        self.trim_tail_lines();
        // Compact only after a substantial prefix has accumulated. Offsets in
        // tail_line_starts remain absolute across compaction.
        if self.tail_start >= self.max_rolling_bytes && self.tail_start >= self.tail.len() - self.tail_start {
            self.tail.drain(..self.tail_start);
            self.tail_offset += self.tail_start;
            self.tail_start = 0;
        }
    }

    /// Byte window: keep at most `max_rolling_bytes`, cutting on a char
    /// boundary exactly as before.
    fn trim_tail_bytes(&mut self) {
        let bytes = self.tail.as_bytes();
        if bytes.len() - self.tail_start <= self.max_rolling_bytes {
            return;
        }
        let mut start = bytes.len() - self.max_rolling_bytes;
        while start < bytes.len() && (bytes[start] & 0xc0) == 0x80 {
            start += 1;
        }
        if start > 0 {
            self.tail_starts_at_line_boundary = bytes[start - 1] == 0x0a;
        }
        self.tail_start = start;
        let absolute_start = self.tail_offset + start;
        while self.tail_line_starts.front().is_some_and(|&off| off < absolute_start) {
            self.tail_line_starts.pop_front();
        }
    }

    /// Line window: keep at most `max_lines + 1` complete lines, so every
    /// `snapshot()` re-splits only the display window instead of the whole
    /// rolling tail. The oracle keeps the last `max_lines` lines, so a window
    /// of `max_lines + 1` complete lines (+ the open line) always contains
    /// everything a one-pass truncation could keep — same bytes out. The
    /// entry after the final newline is the phantom empty line, so the deque
    /// bound is one higher than the real-line target.
    fn trim_tail_lines(&mut self) {
        while self.tail_line_starts.len() > self.max_lines + 2 {
            self.tail_line_starts.pop_front();
        }
        let Some(&first) = self.tail_line_starts.front() else {
            return;
        };
        let cut = first - self.tail_offset;
        if cut == self.tail_start {
            return;
        }
        self.tail_start = cut;
        self.tail_starts_at_line_boundary = true;
    }

    fn snapshot_text(&self) -> String {
        let tail = &self.tail[self.tail_start..];
        if self.tail_starts_at_line_boundary {
            return tail.to_string();
        }
        match tail.find('\n') {
            Some(idx) => tail[idx + 1..].to_string(),
            None => tail.to_string(),
        }
    }

    fn should_use_temp_file(&self) -> bool {
        self.total_raw_bytes > self.max_bytes
            || self.total_decoded_bytes > self.max_bytes
            || self.total_lines > self.max_lines
    }

    fn discard_spill(&mut self) {
        self.temp_writer = None;
        if let Some(path) = self.temp_file_path.take() {
            let _ = std::fs::remove_file(path);
        }
    }

    fn ensure_temp_file(&mut self, expected_raw_bytes: usize) {
        if self.temp_file_path.is_some() || self.raw.len() != expected_raw_bytes {
            return;
        }
        let Some((path, file)) = create_output_file(&self.temp_file_prefix) else {
            return;
        };
        let mut writer = BufWriter::new(file);
        if writer.write_all(&self.raw).is_err() {
            drop(writer);
            let _ = std::fs::remove_file(path);
            return;
        }
        self.raw.clear();
        self.raw.shrink_to_fit();
        self.temp_file_path = Some(path);
        self.temp_writer = Some(writer);
    }
}

/// The capped structured output — string-side twin of the oracle's
/// `readFullOutput`. Under `max_bytes` the buffer moves through unchanged (no
/// second copy of a large stream); beyond it the middle is dropped with the
/// omission marker, first/last halves kept. Head and tail cuts back off to
/// char boundaries exactly like the byte-side path did: an incomplete
/// sequence at a cut is dropped, not replaced.
#[must_use]
pub fn cap_full_output(full: String, max_bytes: usize) -> (String, bool) {
    if js_byte_length(&full) <= max_bytes {
        return (full, false);
    }
    let head_bytes = max_bytes / 2;
    let tail_bytes = max_bytes - head_bytes;
    let head = truncate_string_to_bytes_from_start(&full, head_bytes);
    let tail_start = skip_continuation(full.as_bytes(), full.len() - tail_bytes);
    let tail = String::from_utf8_lossy(&full.as_bytes()[tail_start..]).into_owned();
    let omitted = full.len() - head_bytes - tail_bytes;
    (
        format!("{head}\n\n[... {omitted} bytes omitted ...]\n\n{tail}"),
        true,
    )
}

/// [`cap_full_output`] over a [`FullStream`], without materializing the full
/// text: `Memory` (bounded by the spill threshold) and under-cap spills read
/// through as before; an over-cap spill fetches only the two boundary windows
/// the marker math reads, plus one validation pass proving the raw and decoded
/// lengths coincide. Anything the windows cannot prove byte-exact (invalid
/// UTF-8 changes every cut) takes the exact materialized path.
#[must_use]
pub fn cap_full_output_stream(stream: &FullStream, max_bytes: usize) -> (String, bool) {
    let materialized = |path: &Path| -> (String, bool) {
        cap_full_output(read_spill_string(path), max_bytes)
    };
    let (path, len) = match stream {
        FullStream::Memory(raw) => {
            return cap_full_output(from_utf8_owned(raw.clone()), max_bytes);
        }
        FullStream::Spill { path, len } => (path, *len),
    };
    if len <= max_bytes || !file_is_valid_utf8(path) {
        return materialized(path);
    }
    let head_bytes = max_bytes / 2;
    let tail_bytes = max_bytes - head_bytes;
    // Head cut: `truncate_string_to_bytes_from_start` reads at most
    // `head_bytes` plus the three bytes a boundary backoff can touch.
    let mut head_win = match pread(path, 0, (head_bytes + 4).min(len)) {
        Some(bytes) => bytes,
        None => return materialized(path),
    };
    while head_win.last().is_some_and(|&b| (b & 0xc0) == 0x80) {
        head_win.pop();
    }
    let Ok(head_str) = String::from_utf8(head_win) else {
        return materialized(path);
    };
    let head = truncate_string_to_bytes_from_start(&head_str, head_bytes);
    // Tail cut: `skip_continuation` starts at absolute offset `len -
    // tail_bytes`, so fetch from four bytes earlier and index into it.
    let tail_from = len.saturating_sub(tail_bytes + 4);
    let Some(tail_win) = pread(path, tail_from, len - tail_from) else {
        return materialized(path);
    };
    let start = skip_continuation(&tail_win, len - tail_bytes - tail_from);
    let tail = String::from_utf8_lossy(&tail_win[start..]).into_owned();
    let omitted = len - head_bytes - tail_bytes;
    (
        format!("{head}\n\n[... {omitted} bytes omitted ...]\n\n{tail}"),
        true,
    )
}

/// Read exactly `len` bytes at `offset` (`pread` — no cursor to disturb).
fn pread(path: &Path, offset: usize, len: usize) -> Option<Vec<u8>> {
    use std::os::unix::fs::FileExt;
    let file = File::open(path).ok()?;
    let mut buf = vec![0u8; len];
    file.read_exact_at(&mut buf, offset as u64).ok()?;
    Some(buf)
}

/// Read a spill file into a lossy string in one exact-size allocation.
/// `fs::read`'s doubling growth briefly held ~3x the file — a cost the
/// materialized fallback paths pay on streams the windowed twins decline
/// (e.g. a single giant line), so size the buffer up front instead.
pub(crate) fn read_spill_string(path: &Path) -> String {
    let Ok(mut file) = File::open(path) else {
        return String::new();
    };
    let cap = file.metadata().map_or(0, |meta| meta.len() as usize);
    let mut bytes = Vec::with_capacity(cap);
    if file.read_to_end(&mut bytes).is_err() {
        return String::new();
    }
    from_utf8_owned(bytes)
}

/// True when the whole file decodes as valid UTF-8, read in bounded chunks.
fn file_is_valid_utf8(path: &Path) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let mut buf = vec![0u8; 64 * 1024];
    let mut pending: Vec<u8> = Vec::new();
    loop {
        match file.read(&mut buf) {
            Ok(0) => return pending.is_empty(),
            Ok(n) => {
                if !utf8_chunks_valid(&mut pending, &buf[..n]) {
                    return false;
                }
            }
            Err(_) => return false,
        }
    }
}

/// Validate `chunk`, continuing a `pending` incomplete trailing sequence
/// from the previous chunk: bytes that cannot yet complete a character stay
/// in `pending` for the next round. Shared by every streaming consumer that
/// must treat the raw spill as the decoded stream (only true for valid
/// UTF-8; anything else falls back to the exact lossy materialization).
pub(crate) fn utf8_chunks_valid(pending: &mut Vec<u8>, chunk: &[u8]) -> bool {
    if pending.is_empty() {
        return match std::str::from_utf8(chunk) {
            Ok(_) => true,
            Err(err) => match err.error_len() {
                // Incomplete trailing sequence: defer it.
                None => {
                    pending.extend_from_slice(&chunk[err.valid_up_to()..]);
                    true
                }
                Some(_) => false,
            },
        };
    }
    // At most `4 - pending.len()` leading bytes of `chunk` can complete the
    // pending character; the rest is validated on its own.
    let take = (4 - pending.len()).min(chunk.len());
    let mut combo = [0u8; 4];
    combo[..pending.len()].copy_from_slice(pending);
    combo[pending.len()..pending.len() + take].copy_from_slice(&chunk[..take]);
    let combined = pending.len() + take;
    match std::str::from_utf8(&combo[..combined]) {
        Ok(_) => {
            pending.clear();
            if take < chunk.len() {
                utf8_chunks_valid(pending, &chunk[take..])
            } else {
                true
            }
        }
        Err(err) => match err.error_len() {
            None => {
                if take == chunk.len() {
                    pending.clear();
                    pending.extend_from_slice(&combo[..combined]);
                    true
                } else {
                    false
                }
            }
            Some(_) => false,
        },
    }
}

/// Consume a byte buffer as UTF-8, replacing invalid sequences only when the
/// buffer is not valid UTF-8. String::from_utf8 reuses the allocation, so the
/// common all-valid case is a zero-copy reinterpretation.
pub(crate) fn from_utf8_owned(bytes: Vec<u8>) -> String {
    String::from_utf8(bytes)
        .unwrap_or_else(|err| String::from_utf8_lossy(err.as_bytes()).into_owned())
}

/// Move start forward past UTF-8 continuation bytes so a tail slice begins on a
/// character boundary (the oracle's truncateStringToBytesFromEnd skip).
fn skip_continuation(bytes: &[u8], mut start: usize) -> usize {
    while start < bytes.len() && (bytes[start] & 0xc0) == 0x80 {
        start += 1;
    }
    start
}

/// Create the spill file under the system temp dir, 0600, prefix-tagged.
fn create_output_file(prefix: &str) -> Option<(PathBuf, File)> {
    let dir = std::env::temp_dir();
    let unique = format!(
        "{}-{}-{}.log",
        prefix,
        std::process::id(),
        monotonic_nanos()
    );
    let path = dir.join(unique);
    if !path.to_str().is_some_and(|text| !text.chars().any(char::is_control)) {
        return None;
    }
    let mut options = File::options();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let file = options.open(&path).ok()?;
    Some((path, file))
}

/// Persist bounded in-memory bytes only when their preview omitted output.
pub fn persist_recovery(raw: &[u8]) -> Option<PathBuf> {
    const PREFIX: &str = "superbash-recovery";
    let (path, mut file) = create_output_file(PREFIX)?;
    if file.write_all(raw).is_err() {
        drop(file);
        let _ = std::fs::remove_file(path);
        return None;
    }
    Some(path)
}

const RECOVERY_SWEEP_INTERVAL: Duration = Duration::from_secs(60 * 60);

fn claim_recovery_sweep(last: &mut Option<Instant>, now: Instant) -> bool {
    if last.is_some_and(|prev| now.saturating_duration_since(prev) < RECOVERY_SWEEP_INTERVAL) {
        return false;
    }
    *last = Some(now);
    true
}

/// Expire completed native spills without scanning the shared temp directory
/// on every recovery. One-shot invocations can still sweep on their first spill.
pub fn expire_recoveries(dir: &Path) {
    static LAST_SWEEP: Mutex<Option<Instant>> = Mutex::new(None);
    let Ok(mut last) = LAST_SWEEP.lock() else { return };
    if !claim_recovery_sweep(&mut last, Instant::now()) {
        return;
    }
    drop(last);

    const TTL: Duration = Duration::from_secs(24 * 60 * 60);
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some((pid, timestamp)) = name.to_str()
            .and_then(|s| s.strip_prefix("superbash-recovery-").or_else(|| s.strip_prefix("superbash-native-")))
            .and_then(|s| s.strip_suffix(".log"))
            .and_then(|s| s.split_once('-')) else { continue };
        if pid.parse::<u32>().is_ok() && timestamp.parse::<u128>().is_ok()
            && entry.file_type().is_ok_and(|ty| ty.is_file())
            && entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|age| age > TTL))
        {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

fn monotonic_nanos() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recovery_sweeps_are_rate_limited() {
        let start = Instant::now();
        let mut last = None;
        assert!(claim_recovery_sweep(&mut last, start));
        assert!(!claim_recovery_sweep(&mut last, start + Duration::from_secs(1)));
        let next = start + RECOVERY_SWEEP_INTERVAL;
        assert!(claim_recovery_sweep(&mut last, next));
        assert!(!claim_recovery_sweep(&mut last, next));
    }

    /// TEMPORARY probe: where does superbash spend its per-class time?
    #[test]
    fn stage_probe() {
        use std::time::Instant;
        let body: String = (0..50_000).map(|i| format!("line{i}\n")).collect();
        let t = Instant::now();
        let lines = crate::truncate::split_lines(&body);
        let d_split = t.elapsed();
        let t = Instant::now();
        let compressed = crate::compress::head_tail(&body, 40, 2048, true);
        let d_ht = t.elapsed();
        let t = Instant::now();
        let mut acc = OutputAccumulator::new("probe");
        for chunk in body.as_bytes().chunks(8192) {
            acc.append(chunk);
        }
        acc.finish();
        let d_append = t.elapsed();
        let t = Instant::now();
        let snap = acc.snapshot(false);
        let d_snap = t.elapsed();
        let t = Instant::now();
        let (_text, _trunc) = crate::render::format_output(&mut acc, snap, "");
        let d_render = t.elapsed();
        println!(
            "PROBE bytes={} lines={} split={d_split:?} head_tail={d_ht:?} append={d_append:?} snapshot={d_snap:?} render={d_render:?}",
            body.len(),
            lines.len()
        );
        println!("PROBE compressed_len={}", compressed.content.len());
    }

    #[test]
    fn small_output_never_spills() {
        let mut acc = OutputAccumulator::new("pi-output");
        acc.append(b"hello\nworld\n");
        acc.finish();
        let snap = acc.snapshot(true);
        assert!(!snap.truncation.truncated);
        assert!(snap.full_output_path.is_none());
        assert_eq!(snap.content, "hello\nworld\n");
        // The oracle's streaming counter reports 2 lines here (one completed by
        // the newline, one open) — NOT 3. Verified against OutputAccumulator.
        assert_eq!(snap.truncation.total_lines, 2);
    }

    #[test]
    fn large_output_spills_and_truncates() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        let big = "x".repeat(60 * 1024);
        acc.append(big.as_bytes());
        acc.finish();
        let snap = acc.snapshot(true);
        assert!(snap.truncation.truncated);
        assert!(snap.full_output_path.is_some());
        let path = snap.full_output_path.clone().unwrap();
        assert_eq!(std::fs::read(&path).unwrap().len(), 60 * 1024);
        let (full, was_truncated) = cap_full_output(acc.into_full_text(), 50 * 1024);
        assert!(was_truncated);
        assert!(full.contains("bytes omitted"));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn into_full_text_returns_small_output_without_spill() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(b"hello\nworld\n");
        acc.finish();
        assert_eq!(acc.into_full_text(), "hello\nworld\n");
    }

    #[test]
    fn full_text_returns_the_whole_spilled_stream_uncapped() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        let body: String = (0..3000)
            .map(|i| format!("line{i}\n"))
            .collect();
        acc.append(body.as_bytes());
        acc.finish();
        let snapshot = acc.snapshot(true);
        let path = snapshot.full_output_path.clone().unwrap();
        // The full text sees the middle that the tail snapshot discarded.
        let full = acc.into_full_text();
        assert_eq!(full, body);
        assert!(full.contains("line5\n"));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn full_output_is_returned_verbatim_under_the_limit() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(b"abc");
        acc.append(b"def");
        acc.finish();
        let (full, was_truncated) = cap_full_output(acc.into_full_text(), 50 * 1024);
        assert!(!was_truncated);
        assert_eq!(full, "abcdef");
    }

    #[test]
    fn stdout_and_stderr_interleave_in_arrival_order() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(b"out\n");
        acc.append(b"err\n");
        acc.finish();
        let snap = acc.snapshot(false);
        assert_eq!(snap.content, "out\nerr\n");
    }

    #[test]
    fn empty_output_snapshot_is_empty_and_untruncated() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.finish();
        let snap = acc.snapshot(true);
        assert_eq!(snap.content, "");
        assert_eq!(snap.truncation.total_lines, 0);
        assert!(!snap.truncation.truncated);
        assert!(snap.full_output_path.is_none());
    }

    #[test]
    fn many_small_chunks_reassemble_identically() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        let expected = "line one\nline two\nline three\n";
        for byte in expected.as_bytes() {
            acc.append(&[*byte]);
        }
        acc.finish();
        assert_eq!(acc.snapshot(false).content, expected);
    }

    #[test]
    fn invalid_utf8_is_replaced_not_dropped() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(&[0x61, 0xff, 0x62]);
        acc.finish();
        let content = acc.snapshot(false).content;
        assert!(content.starts_with('a') && content.ends_with('b'));
        assert!(content.contains(char::REPLACEMENT_CHARACTER));
    }

    #[test]
    fn decoder_head_stash_recombines_across_chunk_boundary() {
        // Regression: a chunk ending mid-character whose completing bytes
        // end on a FRESH lead byte. `decode_into`'s combined head then
        // stashes that lead as pending, and the old code decoded the
        // remainder standalone — clobbering the stash, orphaning the lead,
        // and emitting a spurious replacement, so content and the byte
        // counter drifted from one-shot lossy exactly at chunk boundaries
        // that split characters (e.g. `é\n` streams crossing 64 KiB reads:
        // totalBytes 210004 vs the true 210000).
        let mut acc = OutputAccumulator::new("pi-output-test");
        // "ab" + the first byte of the first `é`.
        acc.append(&[b'a', b'b', 0xc3]);
        // Completing `é`, a newline, then a second `é` split the same way
        // within one chunk: head = [0xc3, 0xa9, b'\n', 0xc3] ends on a lead.
        acc.append(&[0xa9, b'\n', 0xc3, 0xa9, b'\n']);
        acc.finish();
        let snap = acc.snapshot(false);
        assert_eq!(snap.content, "ab\u{e9}\n\u{e9}\n");
        assert_eq!(snap.truncation.total_bytes, 8);
    }

    #[test]
    fn truncation_reports_the_byte_cap_cause() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        // 60 KB of digits: over the 50 KB byte cap with few lines.
        acc.append("1".repeat(60 * 1024).as_bytes());
        acc.finish();
        let snap = acc.snapshot(true);
        assert!(snap.truncation.truncated);
        assert_eq!(snap.truncation.truncated_by, Some("bytes"));
        assert!(snap.truncation.last_line_partial);
    }

    #[test]
    fn spill_file_is_not_written_for_small_output() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(b"small\n");
        acc.finish();
        let snap = acc.snapshot(true);
        assert!(snap.full_output_path.is_none());
    }

    #[test]
    fn last_line_bytes_track_the_open_line() {
        let mut acc = OutputAccumulator::new("pi-output");
        acc.append(b"abc\nde");
        assert_eq!(acc.last_line_bytes(), 2);
    }

    #[test]
    fn last_line_bytes_resets_after_a_trailing_newline() {
        let mut acc = OutputAccumulator::new("pi-output");
        acc.append(b"abc\n");
        assert_eq!(acc.last_line_bytes(), 0);
    }

    #[test]
    fn multibyte_character_split_across_chunks_decodes_once() {
        // A pipe hands over whatever bytes are ready, so a 3-byte character can
        // straddle two reads. The streaming decoder must not emit a replacement
        // character per half (the pre-decoder behavior).
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(&[0xE2]);
        acc.append(&[0x82, 0xAC, b'\n']);
        acc.finish();
        let snap = acc.snapshot(false);
        assert_eq!(snap.content, "€\n");
        assert_eq!(snap.truncation.total_bytes, 4);
    }

    #[test]
    fn four_byte_character_split_two_ways_decodes_once() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(&[0xF0, 0x9F]);
        acc.append(&[0x8E, 0x89]);
        acc.finish();
        let snap = acc.snapshot(false);
        assert_eq!(snap.content, "🎉");
        assert_eq!(snap.truncation.total_bytes, 4);
    }

    #[test]
    fn incomplete_sequence_at_end_of_stream_is_one_replacement() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(&[0xE2, 0x82]); // start of a 3-byte char, never completed
        acc.finish();
        assert_eq!(acc.snapshot(false).content, "\u{FFFD}");
    }

    #[test]
    fn cap_full_output_under_cap_moves_the_string_without_a_copy() {
        // The no-duplication contract: under the cap the caller's buffer IS the
        // structured output — no second stream-sized allocation.
        let full = String::from("hello wörld");
        let (structured, truncated) = cap_full_output(full, 1024);
        assert!(!truncated);
        assert_eq!(structured, "hello wörld");
    }

    #[test]
    fn into_full_text_without_spill_returns_the_raw_bytes() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(b"hello ");
        acc.append("wörld".as_bytes());
        acc.finish();
        let full = acc.into_full_text();
        assert_eq!(full, "hello wörld");
    }

    #[test]
    fn cap_full_output_marks_first_and_last_halves_with_a_byte_count() {
        // The head/tail split only applies past the cap; the oracle returns the
        // raw stream verbatim when it fits.
        let full = "a".repeat(60 * 1024);
        let (structured, truncated) = cap_full_output(full, 100);
        assert!(truncated);
        assert!(structured.starts_with(&"a".repeat(50)));
        assert!(structured.ends_with(&"a".repeat(50)));
        assert!(structured.contains("[... 61340 bytes omitted ...]")); // 61440 - 100
    }

    #[test]
    fn cap_full_output_head_drops_an_incomplete_trailing_character() {
        // The head cut lands mid-character; the boundary back-off drops the
        // partial sequence instead of emitting a replacement character.
        let full = format!("aaaéé{}", "a".repeat(60 * 1024));
        let (structured, truncated) = cap_full_output(full, 8); // head=4, tail=4
        assert!(truncated);
        assert!(structured.starts_with("aaa\n\n"), "head must drop the partial char");
        assert!(!structured.contains('\u{FFFD}'));
    }

    #[test]
    fn snapshot_matches_the_oracle_tail_across_chunked_appends() {
        // Streaming compaction contract: incremental window maintenance must be
        // indistinguishable from truncating the assembled stream in one pass —
        // across line, chunk, and UTF-8 sequence boundaries.
        let mut body = String::new();
        for i in 0..3000 {
            body.push_str(&format!("line {i:04} é{}\n", "x".repeat(i % 7)));
        }
        let mut acc = OutputAccumulator::new("pi-output-test");
        for chunk in body.as_bytes().chunks(7) {
            acc.append(chunk);
        }
        acc.finish();
        let snap = acc.snapshot(false);
        let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
        assert_eq!(snap.truncation.content, oracle.content);
        assert_eq!(snap.truncation.total_lines, oracle.total_lines);
        assert_eq!(snap.truncation.output_lines, oracle.output_lines);
        assert_eq!(snap.truncation.truncated, oracle.truncated);
        assert_eq!(snap.truncation.truncated_by, oracle.truncated_by);
    }

    #[test]
    fn snapshot_matches_the_oracle_tail_when_the_byte_window_binds() {
        // Long lines: the rolling byte window (not the line window) drives the
        // trims, and the kept display must still match a one-pass truncation.
        let body: String = (0..100).map(|i| format!("L{i:03} {}\n", "y".repeat(3072))).collect();
        let mut acc = OutputAccumulator::new("pi-output-test");
        for chunk in body.as_bytes().chunks(1021) {
            acc.append(chunk);
        }
        acc.finish();
        let snap = acc.snapshot(false);
        let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
        assert_eq!(snap.truncation.content, oracle.content);
        assert_eq!(snap.truncation.output_bytes, oracle.output_bytes);
        assert_eq!(snap.truncation.last_line_partial, oracle.last_line_partial);
    }

    #[test]
    fn rolling_tail_compaction_preserves_unicode_and_byte_offsets() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        let mut body = String::new();
        for batch in 0..12 {
            let chunk: String = (0..750)
                .map(|i| format!("行 {batch}:{i} 🙂 {}\n", "é".repeat(i % 19)))
                .collect();
            body.push_str(&chunk);
            for bytes in chunk.as_bytes().chunks(997) {
                acc.append(bytes);
            }
            let snap = acc.snapshot(false);
            let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
            assert_eq!(snap.truncation.content, oracle.content);
            assert_eq!(snap.truncation.total_lines, oracle.total_lines);
        }
        assert!(acc.tail_offset > 0, "fixture must force buffer compaction");
    }

    #[test]
    fn snapshot_window_stays_aligned_across_repeated_snapshots() {
        // The daemon's throttled observer snapshots after every chunk window;
        // appending past a snapshot must keep the window oracle-identical.
        let body: String = (0..2500).map(|i| format!("row {i:04} é\n")).collect();
        let mut acc = OutputAccumulator::new("pi-output-test");
        for chunk in body.as_bytes().chunks(97) {
            acc.append(chunk);
            let _ = acc.snapshot(false);
        }
        acc.finish();
        let snap = acc.snapshot(false);
        let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
        assert_eq!(snap.truncation.content, oracle.content);
        assert_eq!(snap.truncation.total_lines, oracle.total_lines);
    }

    #[test]
    fn line_and_byte_windows_bind_together_matches_oracle() {
        // 5000 × ~120 B lines trips BOTH trims (line window and the rolling
        // byte window) — the combined case the one-dimensional tests miss.
        let body: String = (0..5000).map(|i| format!("L{i:04} {}\n", "z".repeat(110))).collect();
        let mut acc = OutputAccumulator::new("pi-output-test");
        for chunk in body.as_bytes().chunks(513) {
            acc.append(chunk);
        }
        acc.finish();
        let snap = acc.snapshot(false);
        let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
        assert_eq!(snap.truncation.content, oracle.content);
        assert_eq!(snap.truncation.output_lines, oracle.output_lines);
        assert_eq!(snap.truncation.output_bytes, oracle.output_bytes);
        assert_eq!(snap.truncation.truncated_by, oracle.truncated_by);
    }

    #[test]
    fn open_last_line_without_newline_is_counted_and_kept() {
        let body: String = (0..2500).map(|i| format!("row {i:04} é\n")).collect();
        let body = format!("{body}tail-no-newline é");
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append(body.as_bytes());
        acc.finish();
        let snap = acc.snapshot(false);
        let oracle = crate::truncate::truncate_tail(&body, DEFAULT_MAX_LINES, DEFAULT_MAX_BYTES);
        assert_eq!(snap.truncation.content, oracle.content);
        assert_eq!(snap.truncation.total_lines, oracle.total_lines);
        assert!(snap.truncation.content.ends_with("tail-no-newline é"));
        assert!(!snap.truncation.last_line_partial);
    }

    #[test]
    fn cap_full_output_tail_cut_backs_off_mid_character() {
        // The tail budget starts inside the final multi-byte character; the
        // boundary skip must drop the partial sequence, not emit a replacement.
        let full = format!("{}éa", "a".repeat(60 * 1024));
        let (structured, truncated) = cap_full_output(full, 8); // head=4, tail=4
        assert!(truncated);
        assert!(!structured.contains('\u{FFFD}'));
        assert!(structured.ends_with("éa"));
        assert!(structured.contains("bytes omitted"));
    }

    #[test]
    fn cap_full_output_empty_input_is_verbatim() {
        let (structured, truncated) = cap_full_output(String::new(), 1024);
        assert!(!truncated);
        assert_eq!(structured, "");
    }

    #[test]
    fn cap_full_output_zero_budget_keeps_only_the_marker() {
        let (structured, truncated) = cap_full_output(String::from("abcdef"), 0);
        assert!(truncated);
        assert_eq!(structured, "\n\n[... 6 bytes omitted ...]\n\n");
    }

    #[test]
    fn spill_file_is_created_with_private_permissions() {
        let mut acc = OutputAccumulator::new("pi-output-test");
        acc.append("x".repeat(60 * 1024).as_bytes());
        acc.finish();
        let snap = acc.snapshot(true);
        let path = snap.full_output_path.clone().expect("spilled");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600, "spill file must not be world-readable");
        }
        let _ = std::fs::remove_file(&path);
    }

    /// Characterization helper — `Truncation` has no `PartialEq`, so compare
    /// every field individually. If a shape ever mismatches, do NOT reconcile:
    /// pin both sides' actual values in separate assertions with a DELTA
    /// comment — a delta kills the planned window_snapshot substitution for
    /// that shape.
    fn assert_snapshot_equivalence(name: &str, acc: &Snapshot, win: &Snapshot) {
        assert_eq!(acc.content, win.content, "{name}: Snapshot.content");
        let a = &acc.truncation;
        let w = &win.truncation;
        assert_eq!(a.content, w.content, "{name}: Truncation.content");
        assert_eq!(a.truncated, w.truncated, "{name}: Truncation.truncated");
        assert_eq!(a.truncated_by, w.truncated_by, "{name}: Truncation.truncated_by");
        assert_eq!(a.total_lines, w.total_lines, "{name}: Truncation.total_lines");
        assert_eq!(a.total_bytes, w.total_bytes, "{name}: Truncation.total_bytes");
        assert_eq!(a.output_lines, w.output_lines, "{name}: Truncation.output_lines");
        assert_eq!(a.output_bytes, w.output_bytes, "{name}: Truncation.output_bytes");
        assert_eq!(
            a.last_line_partial,
            w.last_line_partial,
            "{name}: Truncation.last_line_partial"
        );
        assert_eq!(
            a.first_line_exceeds_limit,
            w.first_line_exceeds_limit,
            "{name}: Truncation.first_line_exceeds_limit"
        );
        assert_eq!(a.max_lines, w.max_lines, "{name}: Truncation.max_lines");
        assert_eq!(a.max_bytes, w.max_bytes, "{name}: Truncation.max_bytes");
    }

    /// Characterization: the live accumulator's `snapshot(false)` and
    /// `window_snapshot` over the lossy-decoded full text are documented as
    /// byte-identical. A later change substitutes one for the other; every
    /// shape below is a pin holding that equivalence in place.
    #[test]
    fn accumulator_snapshot_matches_window_snapshot_on_adversarial_shapes() {
        let short_lines = |n: usize| -> Vec<u8> {
            (0..n).map(|i| format!("line-{i}\n")).collect::<String>().into_bytes()
        };
        let shapes: Vec<(&str, Vec<u8>)> = vec![
            ("trailing_newline", b"alpha\nbeta\n".to_vec()),
            ("no_trailing_newline", b"alpha\nbeta".to_vec()),
            // Incomplete 3-byte sequence at the tail: both decoders emit one
            // replacement character, shifting decoded byte totals identically.
            ("invalid_utf8_tail", b"ok\n\xE2\x82".to_vec()),
            ("giant_single_line_60kb", "x".repeat(60 * 1024).into_bytes()),
            ("exactly_2000_short_lines", short_lines(2000)),
            // 5120 * 10 digits = 50 * 1024 bytes exactly: the untruncated edge.
            ("exactly_50kb_of_digits", "0123456789".repeat(5120).into_bytes()),
            ("crosses_rolling_window_3000_lines", short_lines(3000)),
            ("empty", Vec::new()),
            ("crlf", b"alpha\r\nbeta\r\n".to_vec()),
            ("cr_only", b"alpha\rbeta\r".to_vec()),
        ];
        for (name, raw) in shapes {
            let mut acc = OutputAccumulator::new("char-acc");
            for chunk in raw.chunks(8192) {
                acc.append(chunk);
            }
            acc.finish();
            let acc_snap = acc.snapshot(false);
            // into_full_text is lossy (from_utf8_owned), i.e. exactly the
            // String::from_utf8_lossy(raw).into_owned() the main.rs path
            // feeds window_snapshot.
            let lossy = acc.into_full_text();
            let win_snap = OutputAccumulator::window_snapshot(&lossy, None);
            assert_snapshot_equivalence(name, &acc_snap, &win_snap);
        }
    }
}


#[cfg(test)]
mod stderr_diagnostic_tests {
    use super::OutputAccumulator;

    #[test]
    fn rescues_first_explicit_error_from_stderr_without_changing_raw_bytes() {
        let mut acc = OutputAccumulator::new("superbash-stderr-test");
        acc.append(b"fatal: stdout must not be selected\n");
        acc.append_stderr(b"warning: harmless\r\n\x1b[31mERROR src/build.mjs:19 caf\xc3");
        acc.append_stderr(b"\xa9\x1b[0m\nfatal: later\n");
        acc.finish();
        assert_eq!(acc.stderr_diagnostic(), Some("ERROR src/build.mjs:19 café"));
        assert!(acc.snapshot(false).content.contains("fatal: stdout must not be selected"));
    }

    #[test]
    fn ignores_oversized_lines_and_accepts_final_line_without_newline() {
        let mut acc = OutputAccumulator::new("superbash-stderr-test");
        acc.append_stderr(b"error: ");
        acc.append_stderr(&[b'x'; 800]);
        acc.append_stderr(b"\nprogress: 10/20\nfatal: certificate missing");
        acc.finish();
        assert_eq!(acc.stderr_diagnostic(), Some("fatal: certificate missing"));
    }

    #[test]
    fn ignores_progress_and_warning_only_stderr() {
        let mut acc = OutputAccumulator::new("superbash-stderr-test");
        acc.append_stderr(b"warning: file changed\nProgress 10/20\nno errors detected");
        acc.finish();
        assert_eq!(acc.stderr_diagnostic(), None);
    }
}
