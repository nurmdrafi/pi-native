//! superbash — native shell-output pipeline for the pi agent.
//!
//! The built-in bash tool (TypeScript, `dist/core/tools/bash.js`) is the
//! oracle: this crate owns spawn + streaming + capping + truncation + spill +
//! envelope. The extension layer owns the session-sensitive parts (env and
//! PI_* injection, cancellation, TUI renderers).

mod accumulator;
mod cli;
mod compress;
mod envelope;
mod procgroup;
mod render;
mod runner;
mod serve;
mod truncate;

use std::io::Write;
use std::process::ExitCode;

use accumulator::{cap_full_output_stream, OutputAccumulator};
use cli::{Mode, Request};
use envelope::Success;
use render::{format_output, format_snapshot, structured_limit};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::parse(&args) {
        Ok(Mode::Version) => {
            println!("superbash {VERSION}");
            ExitCode::SUCCESS
        }
        Ok(Mode::Help) => {
            println!("{}", cli::USAGE);
            ExitCode::SUCCESS
        }
        Ok(Mode::Serve) => match serve::run() {
            Ok(()) => ExitCode::SUCCESS,
            Err(message) => {
                eprintln!("superbash --serve: {message}");
                ExitCode::from(3)
            }
        },
        Ok(Mode::OneShot(request)) => one_shot(&request),
        Err(message) => {
            eprintln!("{message}\n{}", cli::USAGE);
            ExitCode::from(2)
        }
    }
}

/// Execute one request and print the envelope. Exit 0 on a completed run
/// (even a non-zero shell exit — the caller reads `exit_code`), 3 on a
/// spawn/IO failure.
fn one_shot(request: &Request) -> ExitCode {
    // Same wire dedup as the daemon: `truncation.content` is an exact prefix
    // of `text`, and the extension restores it on parse, so the one-shot line
    // ships each byte once instead of serializing the display text twice.
    let response = execute_with(request, true);
    let (json, ok) = match &response {
        Ok(success) => (serde_json::to_string(success).unwrap_or_default(), true),
        Err(failure) => (serde_json::to_string(failure).unwrap_or_default(), false),
    };
    let mut stdout = std::io::stdout();
    let _ = writeln!(stdout, "{json}");
    let _ = stdout.flush();
    if ok {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(3)
    }
}

/// The whole pipeline for one request: spawn → collect → cap → envelope.
pub fn execute(request: &Request) -> Result<Success, envelope::Failure> {
    execute_with(request, false)
}

/// `omit_truncation_content`: daemon-only wire dedup (see the call site).
pub fn execute_with(
    request: &Request,
    omit_truncation_content: bool,
) -> Result<Success, envelope::Failure> {
    execute_observed(request, omit_truncation_content, &mut runner::NoObserver)
}

/// Like execute_with, with a runner::RunObserver the daemon uses to report the
/// child pid and throttled partial output while the command runs.
pub fn execute_observed(
    request: &Request,
    omit_truncation_content: bool,
    observer: &mut dyn runner::RunObserver,
) -> Result<Success, envelope::Failure> {
    // Use a native-only namespace so expiry cannot remove legacy bash spills.
    let mut accumulator = OutputAccumulator::new("superbash-native");
    let outcome = runner::run_observed(request, &mut accumulator, observer);
    accumulator.finish();

    if let Some(message) = outcome.spawn_error {
        let snapshot = accumulator.snapshot(false);
        let (text, _) = format_output(&mut accumulator, snapshot, "");
        let detail = if text.trim().is_empty() {
            message
        } else {
            format!("{text}\n\n{message}")
        };
        return Err(envelope::failure("spawn", detail));
    }
    if outcome.timed_out {
        let snapshot = accumulator.snapshot(false);
        let (text, _) = format_output(&mut accumulator, snapshot, "");
        let secs = request.timeout_seconds.unwrap_or_default();
        let status = format!("Command timed out after {secs} seconds");
        return Err(envelope::failure(
            "timeout",
            render::append_status(&text, &status),
        ));
    }
    let Some(exit_code) = outcome.exit_code else {
        return Err(envelope::failure(
            "io",
            "Command terminated without an exit code",
        ));
    };

    // ---- Option B: Tier-1 shadow pre-pass over the FULL stream ----
    // Compress the complete output so errors buried in the middle of a huge
    // failing stream survive, then feed the compressed text through the legacy
    // tail-truncation/parity path, unchanged, so the envelope shape is intact.
    let kind = compress::classify(&request.command);
    let success = exit_code == 0;
    let stderr_diagnostic = (!success && kind == compress::CommandKind::Generic)
        .then(|| accumulator.stderr_diagnostic().map(str::to_owned))
        .flatten();
    // Display snapshot taken BEFORE the stream is consumed (persist=false:
    // pure read, no side effects). When Tier-1 returns the stream verbatim,
    // this snapshot is the display source — the window snapshot over that
    // verbatim content is pinned equal to it by the accumulator tests.
    let display_snapshot = accumulator.snapshot(false);
    let display_total_lines = display_snapshot.truncation.total_lines;
    let display_total_bytes = display_snapshot.truncation.total_bytes;
    // Original char count for the compression metadata, without
    // materializing: equals the materialized text's `.chars().count()`.
    let original_chars = accumulator.total_chars();
    let structured_output_path = accumulator.temp_output_path();
    let last_line_bytes = accumulator.last_line_bytes();
    // The stream itself — never materialized on the generic path: the spill
    // file is read in bounded windows straight from disk.
    let raw_complete = accumulator.has_full_stream();
    let stream = if raw_complete {
        accumulator.into_stream()
    } else {
        // A failed raw spill still leaves the bounded display tail available.
        accumulator::FullStream::Memory(display_snapshot.content.as_bytes().to_vec())
    };
    let mut full_output_path = structured_output_path
        .as_ref()
        .map(|path| path.to_string_lossy().into_owned());
    // Prune to the model-visible budget (40 lines / 2 KB), not the accumulator's
    // 2000 / 50 KB spill cap, so the gate's H1 can pass the result through.
    let (max_lines, max_bytes) = if !success {
        // The extension appends this status after two newlines. Make room
        // before selecting diagnostic windows, not by cutting their tail.
        let footer = format!("\n\nCommand exited with code {exit_code}");
        (compress::COMPRESS_MAX_LINES - 2, compress::COMPRESS_MAX_BYTES - footer.len())
    } else {
        (compress::COMPRESS_MAX_LINES, compress::COMPRESS_MAX_BYTES)
    };
    // Keep ordinary scripts and disk-backed generic streams on their existing
    // fast path. This affects preview selection only, never execution.
    let kind = if !success && raw_complete && kind == compress::CommandKind::Generic
        && (display_total_lines > max_lines || display_total_bytes > max_bytes)
        && let accumulator::FullStream::Memory(raw) = &stream
        && compress::has_node_compiler_diagnostic(&request.command, raw)
    {
        compress::CommandKind::Build
    } else {
        kind
    };
    // A raw preview hits the limit even when the recovery file could not
    // be written. Preserve the prior spill-only classification as well.
    let original_truncated = display_snapshot.truncation.truncated
        || structured_output_path.is_some();
    let recovery_budget = |footer: &str| {
        // The head/tail strategy budgets its content windows separately from
        // its generated omission marker (up to two usize counts plus framing).
        (max_lines - 1, max_bytes.saturating_sub(footer.len() + 80))
    };
    let recovery_footer = |path: Option<&str>| match path {
        Some(path) if path.len() + 80 < max_bytes => format!("\n[Full output: {path}]"),
        Some(_) => "\n[Full output saved; recovery path exceeds the display budget.]".to_owned(),
        None => "\n[Output omitted; full output could not be saved.]".to_owned(),
    };
    let (preview_lines, preview_bytes) = if original_truncated || !raw_complete {
        recovery_budget(&recovery_footer(full_output_path.as_deref()))
    } else {
        (max_lines, max_bytes)
    };
    let (mut compressed, mut input_unchanged) =
        compress::compress_output_stream(&stream, kind, success, preview_lines, preview_bytes);
    let preview_oversized = if input_unchanged {
        display_snapshot.content.split('\n').count() > max_lines || display_total_bytes > max_bytes
    } else {
        compressed.content.split('\n').count() > max_lines || compressed.content.len() > max_bytes
    };
    let recovery = if compressed.omitted_chars > 0 || preview_oversized || original_truncated || !raw_complete {
        if full_output_path.is_none() && raw_complete
            && let accumulator::FullStream::Memory(raw) = &stream
        {
            full_output_path = accumulator::persist_recovery(raw)
                .map(|path| path.to_string_lossy().into_owned());
        }
        if let Some(dir) = full_output_path.as_deref().and_then(|path| std::path::Path::new(path).parent()) {
            accumulator::expire_recoveries(dir);
        }
        let footer = recovery_footer(full_output_path.as_deref());
        if !original_truncated && raw_complete
            && (compressed.content.lines().count() > max_lines - 1
                || compressed.content.len() > max_bytes.saturating_sub(footer.len()))
        {
            let (lines, bytes) = recovery_budget(&footer);
            (compressed, input_unchanged) =
                compress::compress_output_stream(&stream, kind, success, lines, bytes);
        }
        Some(footer)
    } else {
        None
    };

    // Parity-shaped display + truncation over the (cleaned/pruned) stream.
    // When compression kept the stream whole (Strategy::None) the shadow
    // accumulator would re-copy the entire stream and spill it to a SECOND
    // temp file just to recover the tail window (measured: 68 ms of a 298 ms
    // 32 MiB run) — and its spill path leaked into the display note, naming a
    // file deleted immediately after. Compute the same tail-window snapshot
    // directly from the compressed text instead; the note then names the
    // ORIGINAL spill, which holds the untouched stream. When an omission
    // strategy fired the compressed text is tiny, so the scratch accumulator
    // stays the cheap path for it.
    let (mut text, mut truncation, truncated) = if compressed.strategy == compress::Strategy::None
        && input_unchanged
    {
        // Verbatim result: the accumulator's own window is the display text's
        // source (equal to the window snapshot over the verbatim content,
        // pinned by the accumulator tests), and the trailing-open-line bytes
        // are exactly `last_line_bytes`. No copy of the stream ever exists.
        let truncated = display_snapshot.truncation.truncated;
        let (text, truncation) = format_snapshot(display_snapshot, last_line_bytes, "(no output)");
        (text, truncation, truncated)
    } else if compressed.strategy == compress::Strategy::None {
        // ANSI-stripped verbatim (cleaning alone brought it within budget):
        // the cleaned body is materialized by construction and rare — keep the
        // window-snapshot path over it.
        let snapshot =
            OutputAccumulator::window_snapshot(&compressed.content, structured_output_path.clone());
        // Bytes of the trailing open line, as scratch.last_line_bytes() gave.
        let open_line = compressed
            .content
            .rfind('\n')
            .map_or(compressed.content.len(), |idx| compressed.content.len() - idx - 1);
        let truncated = snapshot.truncation.truncated;
        let (text, truncation) = format_snapshot(snapshot, open_line, "(no output)");
        (text, truncation, truncated)
    } else {
        let mut scratch = OutputAccumulator::new("superbash-shadow");
        scratch.append(compressed.content.as_bytes());
        scratch.finish();
        let snapshot = scratch.snapshot(false);
        let truncated = snapshot.truncation.truncated;
        let (text, truncation) = format_output(&mut scratch, snapshot, "(no output)");
        // If the shadow pre-pass still overflows, the scratch accumulator wrote
        // its OWN spill; the model-visible reference must point at the ORIGINAL
        // full spill (which holds the untouched stream), not the scratch copy.
        let shadow_spill = scratch.temp_output_path();
        drop(scratch);
        if let Some(path) = shadow_spill {
            let _ = std::fs::remove_file(path);
        }
        (text, truncation, truncated)
    };
    if let Some(footer) = recovery {
        if let Some(t) = &truncation {
            // The parity renderer's ranges describe its input, which may be a
            // compressed preview rather than raw lines. Emit just one pointer.
            text = t.content.trim_end_matches('\n').to_owned();
        }
        text.truncate(text.trim_end_matches('\n').len());
        let body_bytes = max_bytes.saturating_sub(footer.len());
        let body_lines = max_lines - 1;
        if text.len() > body_bytes || text.split('\n').count() > body_lines {
            text = compress::fit_recovery_preview(&text, body_lines, body_bytes, kind);
        }
        if let Some(diagnostic) = stderr_diagnostic.as_deref()
            && kind == compress::CommandKind::Generic
            && !text.lines().any(|line| line.trim() == diagnostic)
        {
            let prefix = format!("[stderr] {diagnostic}\n");
            let rest = compress::fit_recovery_preview(
                &text,
                body_lines - 1,
                body_bytes.saturating_sub(prefix.len()),
                kind,
            );
            text = prefix + &rest;
        }
        text.push_str(&footer);
    }
    // `truncation.content` duplicates `text` on the wire; drop it for the daemon
    // exactly as before (the extension restores it from `text`).
    if omit_truncation_content
        && let Some(t) = truncation.as_mut()
    {
        t.content = String::new();
    }

    // Legacy truncation still uses the original parity window, independently
    // of the recovery path for display-only omissions.
    // Compression is a separate, additive signal (`compression` metadata + the
    // omission marker in `text`), so machine-readable parity is preserved even
    // though the display text diverges by design.
    //
    // The scratch accumulator ran over the compressed (fitting) text, so its own
    // `truncated` is false. To keep the envelope consistent with the original
    // window, recompute from the accumulator's real spill state.
    let truncated = original_truncated || truncated;
    if truncation.is_none() && original_truncated {
        // The original spilled: surface an oracle-shaped truncation object so the
        // extension's `details` carries the spill reference. The stream totals
        // come from the display snapshot's counters — the same values the
        // materialized text's `lines().count()` / `len()` would report — and a
        // verbatim result repeats them as the output counts.
        let verbatim = compressed.strategy == compress::Strategy::None && input_unchanged;
        let (output_lines, output_bytes) = if verbatim {
            (display_total_lines, display_total_bytes)
        } else {
            (compressed.content.lines().count(), compressed.content.len())
        };
        truncation = Some(crate::truncate::Truncation {
            content: String::new(),
            truncated: true,
            truncated_by: Some("bytes"),
            total_lines: display_total_lines,
            total_bytes: display_total_bytes,
            output_lines,
            output_bytes,
            last_line_partial: false,
            first_line_exceeds_limit: false,
            max_lines: compress::COMPRESS_MAX_LINES,
            max_bytes: compress::COMPRESS_MAX_BYTES,
        });
    }
    let compression = if compressed.strategy == compress::Strategy::None {
        None
    } else {
        Some(compress::CompressionMeta {
            strategy: compressed.strategy.as_str(),
            original_chars,
            visible_chars: compressed.content.chars().count(),
            omitted_chars: compressed.omitted_chars,
            spill_used: full_output_path.is_some(),
            full_output_path: full_output_path.clone(),
        })
    };
    let token_estimate = compress::token_estimate(&text);

    // Derive the programmatic payload from the stream: under the 1 MiB cap
    // the buffer moves through with no second copy, past it the middle is
    // replaced by the oracle's omission marker — assembled from the two
    // boundary windows, not a materialization.
    let (structured_output, structured_truncated) =
        cap_full_output_stream(&stream, structured_limit());
    let structured_truncated = structured_truncated || !raw_complete;

    Ok(Success {
        ok: true,
        text,
        truncated,
        full_output_path,
        exit_code,
        wall_time_seconds: outcome.wall_time_seconds,
        structured_output,
        structured_truncated,
        truncation,
        last_line_bytes,
        compression,
        token_estimate,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cli::Request;

    fn run_command(command: &str) -> Success {
        run_command_env(command, None)
    }

    fn run_command_env(command: &str, env: Option<std::collections::HashMap<String, String>>) -> Success {
        let request = Request {
            command: command.to_string(),
            cwd: std::env::temp_dir(),
            timeout_seconds: None,
            env,
        };
        execute(&request).expect("command runs")
    }

    /// Strip the trailing `[... Showing ... Full output: <path>]` / `[output
    /// capped ... <path>]` note, leaving only the compressed content — the
    /// note carries a unique spill filename and is not part of the payload.
    fn body_without_spill_note(text: &str) -> &str {
        match text.rfind("\n[Full output:") {
            Some(idx) => &text[..idx],
            None => text,
        }
    }

    #[test]
    fn small_output_has_no_spill_and_no_compression() {
        let env = run_command("printf 'hello\\nworld\\n'");
        // Within budget: byte-identical passthrough (trailing newline kept,
        // matching the built-in oracle).
        assert_eq!(env.text, "hello\nworld\n");
        assert!(env.full_output_path.is_none());
        assert!(env.compression.is_none());
        assert!(env.token_estimate > 0);
    }

    #[test]
    fn oversized_successful_output_is_compressed_within_budget() {
        // The preview omits lines before the legacy line cap is reached.
        let env = run_command("seq 1 120");
        assert!(!env.truncated);
        let path = env.full_output_path.as_ref().expect("raw recovery path");
        assert_eq!(std::fs::read_to_string(path).unwrap(), env.structured_output);
        std::fs::remove_file(path).unwrap();
        let c = env.compression.expect("compression meta");
        assert_eq!(c.strategy, "head-tail");
        assert!(c.omitted_chars > 0);
        assert!(env.text.contains("omitted"), "carries an omission marker");
        assert!(
            env.text.split('\n').count() <= compress::COMPRESS_MAX_LINES + 4,
            "fits the model-visible line budget"
        );
    }

    #[test]
    fn repeated_progress_preview_keeps_exact_recovery() {
        let env = run_command("i=0; while [ $i -lt 300 ]; do printf 'progress ready\\n'; i=$((i+1)); done");
        let path = env.full_output_path.as_ref().expect("raw recovery path");
        assert_eq!(std::fs::read_to_string(path).unwrap(), "progress ready\n".repeat(300));
        std::fs::remove_file(path).unwrap();
        assert!(env.text.len() < 200);
        assert!(env.text.contains("299 lines"));
        assert_eq!(env.compression.expect("compression metadata").strategy, "head-tail");
    }

    #[test]
    fn final_budget_reserves_the_exit_footer_on_failures() {
        // Native reserves space for the adapter's exit status independently
        // of which gate budget profile is active.
        let footer = "\n\nCommand exited with code 1";
        assert_eq!(
            compress::COMPRESS_MAX_LINES - 2,
            38,
            "two footer lines stay reserved"
        );
        let budget = compress::COMPRESS_MAX_BYTES - footer.len();
        let mut accumulator = OutputAccumulator::new("superbash-budget-probe");
        accumulator.append("error: wide \u{1F30D}\n".repeat(500).as_bytes());
        accumulator.finish();
        let (compressed, _) = compress::compress_output_stream(
            &accumulator.into_stream(),
            compress::classify("cargo test"),
            false,
            38,
            budget,
        );
        assert!(compressed.content.len() <= budget);
        assert!(compressed.content.split('\n').count() <= 38);
    }

    #[test]
    fn output_beyond_the_spill_cap_still_spills() {
        // Beyond the accumulator's 50 KB spill cap the original stream is kept
        // in a spill file, referenced from the envelope.
        let env = run_command("seq 1 20000");
        assert!(env.full_output_path.is_some(), "spill reference kept");
        assert!(env.compression.is_some(), "compression meta present");
    }

    #[test]
    fn oversized_failing_test_preserves_middle_error_lines() {
        // Errors sit in the MIDDLE of a huge failing stream. Option B must
        // surface them even though legacy tail truncation would drop them.
        // A stub `cargo` on PATH forces the Test classification while emitting
        // a deterministic failing stream.
        let dir = std::env::temp_dir().join(format!("superbash-stub-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let stub = dir.join("cargo");
        std::fs::write(
            &stub,
            "#!/bin/sh\n\
             i=0; while [ $i -lt 5000 ]; do echo \"   Compiling dep$i\"; i=$((i+1)); done; \
             echo 'error[E0308]: mismatched types'; \
             echo '  --> src/main.rs:42:5'; \
             echo 'test result: FAILED. 3 passed; 1 failed'; \
             i=0; while [ $i -lt 5000 ]; do echo \"   trailing noise $i\"; i=$((i+1)); done; \
             exit 1\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&stub, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let mut env_map = std::collections::HashMap::new();
        env_map.insert(
            "PATH".to_string(),
            format!("{}:/usr/bin:/bin", dir.display()),
        );
        let env = run_command_env("cargo test", Some(env_map));
        let _ = std::fs::remove_dir_all(&dir);

        assert_eq!(env.exit_code, 1);
        let c = env.compression.expect("compression meta");
        assert_eq!(c.strategy, "error-priority");
        assert!(
            env.text.contains("error[E0308]: mismatched types"),
            "middle error line must survive: {}",
            &env.text[..env.text.len().min(200)]
        );
        assert!(env.text.contains("--> src/main.rs:42:5"));
        assert!(env.text.contains("test result: FAILED. 3 passed; 1 failed"));
    }

    #[test]
    fn multibyte_output_stays_valid_utf8() {
        let env = run_command("sh -c 'for i in $(seq 1 5000); do echo \"\u{8a9e}\u{8a9e}\u{8a9e}\u{8a9e}\"; done'");
        assert!(!env.text.contains('\u{FFFD}'));
        assert!(env.text.is_char_boundary(0));
        assert!(env.text.is_char_boundary(env.text.len()));
    }

    #[test]
    fn timeout_output_keeps_the_timeout_status() {
        let request = Request {
            command: "sleep 5".to_string(),
            cwd: std::env::temp_dir(),
            timeout_seconds: Some(0.2),
            env: None,
        };
        match execute(&request) {
            Err(failure) => assert_eq!(failure.error.kind, "timeout"),
            Ok(_) => panic!("expected timeout failure"),
        }
    }

    #[test]
    fn compression_is_deterministic_across_runs() {
        let a = run_command("seq 1 5000");
        let b = run_command("seq 1 5000");
        // The spill note carries a unique temp path per run; the compressed
        // payload itself must be byte-identical.
        assert_eq!(
            body_without_spill_note(&a.text),
            body_without_spill_note(&b.text)
        );
        assert_eq!(
            a.compression.map(|c| c.omitted_chars),
            b.compression.map(|c| c.omitted_chars)
        );
    }
}
