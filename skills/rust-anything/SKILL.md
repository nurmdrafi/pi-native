---
name: rust-anything
description: >
  Write, review, refactor, and optimize Rust code, or migrate code to Rust from
  another language. Covers ownership, errors, unsafe code, concurrency, APIs,
  allocation, profiling, testing, and behavior-preserving ports.
  Use when a task edits, reviews, refactors, or speeds up Rust code (cargo
  projects, .rs files), fixes borrow-checker, lifetime, or unsafe errors, or
  ports code from another language to Rust.
disable-model-invocation: true
license: MIT
metadata:
  author: leonardomso
  version: "1.5.1"
  sources:
    - Rust API Guidelines
    - Rust Performance Book
    - Rust 2024 Edition Guide
    - The Rustonomicon
    - Achieving warp speed with Rust (jFransham, gist)
    - ripgrep, tokio, serde, polars, axum, cargo codebases
---

Resolve reference paths relative to this skill, not the session cwd.

# Rust development and migration

## Instructions

- **Write or review Rust:** use the task table below and open the matching rules in the [rule index](references/quick-reference.md). Follow the project's edition, minimum Rust version, and Cargo settings.
- **Improve performance:** [profile the real workload and measure benchmark noise](references/perf-profile-first.md). Verify output parity before comparing optimized builds.
- **Port to Rust:** read the [migration workflow](references/migration.md) before choosing a unit. Verify the caller's contract before switching; use whole-app replay as well if replacing the application. No migration CLI is required.

## Rule application by task

Prioritize correctness and soundness over style or tuning. To evaluate build-profile changes, see [release profile trade-offs](references/perf-release-profile.md).

| Task | Primary Categories |
|------|-------------------|
| New function | `own-`, `err-`, `name-`, `pat-` |
| New struct/API | `api-`, `type-`, `conv-`, `doc-` |
| Async code | `async-`, `own-` |
| Concurrency / parallelism | `conc-`, `async-`, `own-` |
| Unsafe code | `unsafe-`, `type-`, `test-` |
| Error handling | `err-`, `api-`, `pat-` |
| Type conversions | `conv-`, `api-` |
| Serialization (serde) | `serde-`, `type-`, `api-` |
| Numeric / arithmetic | `num-`, `type-` |
| Macros / code generation | `macro-`, `anti-` |
| Closures / callbacks | `closure-`, `type-` |
| Logging / observability | `obs-`, `err-` |
| Memory optimization | `mem-`, `own-`, `perf-` |
| Performance tuning | `opt-`, `mem-`, `perf-` |
| Code review | `anti-`, `lint-` |

## Examples

- **Review a mutex used in an async handler:** check whether the guard lives across an `.await`. Release it before the await if the waiting operation does not require exclusive access; test that concurrent requests still preserve shared state.
- **Port a JavaScript sorter to Rust:** record duplicate-key ordering and non-ASCII inputs; replay through the real binding before benchmarking. Compare end-to-end throughput against the original, including conversion cost.

---

## Sources & Attribution

This skill is an independent synthesis of official Rust guidance, well-known books, and patterns from widely-used crates. It is not affiliated with or endorsed by the Rust project or any crate author; the text and code examples are original.

**Official Rust documentation**
- [The Rust Reference](https://doc.rust-lang.org/reference/)
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/)
- [The Rustonomicon](https://doc.rust-lang.org/nomicon/) (unsafe code)
- [Rust 2024 Edition Guide](https://doc.rust-lang.org/edition-guide/rust-2024/)
- [The Cargo Book](https://doc.rust-lang.org/cargo/)
- [Standard library docs](https://doc.rust-lang.org/std/) and [release notes](https://doc.rust-lang.org/releases.html)

**Books & guides**
- [The Rust Performance Book](https://nnethercote.github.io/perf-book/) — Nicholas Nethercote
- [Rust Design Patterns](https://rust-unofficial.github.io/patterns/) — rust-unofficial
- [Rust Atomics and Locks](https://marabos.nl/atomics/) — Mara Bos
- [Effective Rust](https://effective-rust.com/) — David Drysdale

**Tooling**
- [Clippy lint documentation](https://rust-lang.github.io/rust-clippy/)
- [Miri](https://github.com/rust-lang/miri)

**Real-world codebases studied for idioms**
- ripgrep, tokio, serde, clap, polars, axum, cargo, hyper, bevy, rayon, and dtolnay's crates (thiserror, anyhow, syn)

This project is MIT-licensed. Referenced upstream materials remain under their own licenses (the official Rust docs and API Guidelines are dual MIT / Apache-2.0).
