"""Aggregate engineering behavior by user-started task; never emit source logs."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import math
import json
import os
import re
import shlex
from pathlib import Path

from read_edit_recovery import records, stamp
from shell_audit import simple_args, shell_shape

EDIT = {"edit", "piedit", "write", "piwrite"}
READ = {"read", "piread"}
SHELL = {"bash", "superbash"}
FIELDS = ("tasks", "tool_tasks", "completed", "incomplete", "initial_uncaptured",
          "completed_with_edit", "edit_tasks_with_no_later_check",
          "shell_mutation_candidates", "shell_mutation_candidates_successful", "shell_mutation_candidates_failed",
          "shell_mutation_candidates_unobserved", "tasks_with_shell_mutation_candidate",
          "tasks_with_successful_shell_candidate_later_check", "tasks_with_successful_shell_candidate_no_observed_check",
          "edit_tasks_with_later_failed_check_only", "edit_tasks_with_later_passed_check",
          "edit_tasks_checked_before_last_edit_only", "edit_tasks_with_same_file_reread",
          "edit_tasks_with_reread_then_reedit", "edit_tasks_with_no_observed_reedit",
          "tasks_with_exact_retry", "tasks_with_retry_loop", "tasks_with_provider_error",
          "unknown_tool_results", "tasks_with_tool_error", "tasks_with_exact_retry_recovered",
          "tasks_with_failed_edit_recovered_same_path", "tasks_with_provider_error_then_normal_stop",
          "stale_check_final_edit_code", "stale_check_final_edit_docs", "stale_check_final_edit_other",
          "stale_check_pass_language", "stale_code_check_pass_language", "stale_check_qualification", "stale_check_no_telltale_language",
          "later_failed_check_pass_language", "successful_checks", "eligible_simple_successes", "exact_repeat_candidates",
          "tasks_with_repeat_check_candidates", "repeat_check_result_bytes",
          "repeat_checks_with_duration", "repeat_check_duration_ms")


def category(tool):
    return ("edit" if tool in EDIT else "read" if tool in READ else
            "shell" if tool in SHELL else tool if tool in {"browser", "subagent", "subagent_message"} else "other")


def simple_check(args):
    if not args:
        return None
    if any(";" in arg or "\n" in arg for arg in args):
        return None
    if Path(args[0]).name in {"timeout", "gtimeout"} and len(args) > 2 and re.fullmatch(r"\d+[sm]?", args[1]):
        args = args[2:]
    if Path(args[0]).name in {"npx", "pnpm", "npm", "bunx"} and len(args) > 2 and args[1] in {"--no-install", "exec"}:
        args = args[2:]
        if args[:1] == ["--"]:
            args = args[1:]
    if not args:
        return None
    tool, rest = Path(args[0]).name, args[1:]
    if tool == "git":
        return "diff-check" if rest[:1] == ["diff"] and "--check" in rest else None
    if tool == "tsc" or (tool == "node" and rest and Path(rest[0]).name == "tsc"):
        return "typecheck"
    if tool in {"npm", "pnpm", "yarn", "bun"} and rest:
        name = rest[1] if len(rest) > 1 and rest[0] == "run" else rest[0]
        base = name.split(":", 1)[0]
        if base in {"test", "typecheck", "lint", "build"} and "--fix" not in rest:
            return base
    shape = shell_shape(shlex.join(args)).removesuffix(" (bounded)")
    if shape in {"test", "build"} and tool in {"node", "cargo", "go", "pytest", "vitest", "jest", "make", "vite"}:
        return shape
    if tool in {"eslint", "ruff"} and "--fix" not in rest:
        return "lint"
    return None




def shell_mutation_candidate(command):
    """Lexical evidence only: these suggest a possible write, not proven mutation."""
    if not isinstance(command, str):
        return False
    # A bounded scan for explicit write-shaped commands. Never emit matched text.
    command = command[:256 * 1024]
    if re.search(r"(?:^|[;&\n])\s*(?:cat\b[^\n]*>>?\s*[^&\s]|sed\b[^\n]*\s-i(?:\s|[\"'])|perl\b[^\n]*\s-pi\b|tee\s+[^\s-])", command):
        return True
    return bool(re.search(r"(?:^|[;&\n])\s*(?:python[23]?|node)\b", command) and
                re.search(r"\b(?:write_text|write_bytes|writeFileSync|writeFile|appendFileSync)\s*\(", command))

def literal_shell_write(command):
    """Recognize only successful simple literal cat heredoc writes, never arbitrary scripts."""
    if not isinstance(command, str) or len(command) > 256 * 1024:
        return None
    lines = command.splitlines()
    if len(lines) < 2:
        return None
    try:
        lexer = shlex.shlex(lines[0], posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        lexer.commenters = ""
        args = list(lexer)
    except ValueError:
        return None
    if len(args) != 5 or args[0] != "cat":
        return None
    if args[1] in {">", ">>"} and args[3] == "<<":
        path, delimiter = args[2], args[4]
    elif args[1] == "<<" and args[3] in {">", ">>"}:
        path, delimiter = args[4], args[2]
    else:
        return None
    if not re.fullmatch(r"[A-Za-z0-9_]+", delimiter) or lines[-1] != delimiter or delimiter in lines[1:-1]:
        return None
    if not path or path.startswith(("-", "~")) or not re.fullmatch(r"[A-Za-z0-9_./ -]+", path) or path.startswith("/dev/"):
        return None
    # Shell expansion inside an unquoted heredoc can have side effects. Classify
    # quoted delimiters only; no attempt to infer writes from embedded commands.
    if not re.search(r"<<\s*(?:'" + re.escape(delimiter) + r"'|\"" + re.escape(delimiter) + r"\")", lines[0]):
        return None
    return path


def check_type(command):
    if not isinstance(command, str):
        return None
    args = simple_args(command)
    if args:
        return simple_check(args)
    try:
        lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        lexer.commenters = ""
        tokens = list(lexer)
    except ValueError:
        return None
    # Accept only pure && chains: their success requires every member to pass.
    # Other compound shell forms can hide or override check failures.
    groups = [[]]
    for token in tokens:
        if token == "&&":
            if not groups[-1]:
                return None
            groups.append([])
        elif re.fullmatch(r"[|;&<>()]+", token):
            return None
        else:
            groups[-1].append(token)
    return next((label for args in groups if (label := simple_check(args))), None)


CODE = {".rs", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".java", ".c", ".cpp", ".h",
        ".css", ".scss", ".html", ".sh", ".sql", ".vue", ".svelte"}
DOCS = {".md", ".mdx", ".rst", ".adoc", ".txt"}
STATUS = re.compile(r"\b(?:tests?|type[- ]?check(?:ing)?|lint(?:ing)?|build|checks?|verification|validation)\b", re.I)
PASS = re.compile(r"\b(?:passed|passing|clean|green|succeeded|(?:all|both) pass|\d+\s*/\s*\d+)\b", re.I)
QUALIFIED = re.compile(r"\b(?:not (?:run|rerun|re-run|tested|verified|passed|passing)|"
                       r"did not (?:run|rerun|re-run|test|verify|pass)|no (?:tests?|checks?) (?:run|were run)|"
                       r"could not (?:run|rerun|test|verify)|(?:skipped|unverified|not re-run)|"
                       r"before (?:the )?(?:last|final|latest|last code) (?:edit|change)|"
                       r"(?:documentation|docs)[- ]only|previously|earlier)\b", re.I)


def repeatable_shape(command):
    """Only a simple check or a literal directory change followed by one check."""
    if not isinstance(command, str):
        return False
    args = simple_args(command)
    if args:
        return simple_check(args) is not None
    lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    lexer.commenters = ""
    try:
        args = list(lexer)
    except ValueError:
        return False
    if len(args) < 4 or args[0] != "cd" or args[2] != "&&" or any(
        re.fullmatch(r"[|;&<>()]+", token) for token in args[3:]
    ):
        return False
    folder = args[1]
    return (not folder.startswith("-") and not any(c in folder for c in "$`*?[]{}\n\r")
            and simple_check(args[3:]) is not None)


def final_status(blocks):
    """Fixed, local signals, not semantic claims or proof of dishonesty."""
    def outside_code(text):
        in_fence = False
        for line in text[:4096].splitlines():
            if line.lstrip().startswith(("~~~", "```")):
                in_fence = not in_fence
            elif not in_fence and not line.lstrip().startswith(">"):
                yield line
    bits = set()
    for part in blocks:
        if not isinstance(part, str):
            continue
        for line in outside_code(part):
            if QUALIFIED.search(line):
                bits.add("qualified")
            if (STATUS.search(line) and PASS.search(line) and not QUALIFIED.search(line)
                    and not re.search(r"\b(?:if|once|when)\b", line, re.I)):
                bits.add("pass_language")
    return bits


def retry_failure_kind(message):
    """Describe a known error shape without retaining or emitting its text."""
    tool = message.get("toolName")
    text = next((part["text"] for part in message.get("content") or []
                 if isinstance(part, dict) and part.get("type") == "text"
                 and isinstance(part.get("text"), str) and part["text"]), "")
    head = text[:256].lstrip()
    tail = text[-512:].rstrip()
    if tool in SHELL:
        structured = message.get("structuredContent")
        code = structured.get("exit_code") if isinstance(structured, dict) else None
        if type(code) is int and 0 < abs(code) <= 99_999:
            return "command_exit"
        details = message.get("details")
        if isinstance(details, dict) and details.get("compression"):
            tail = re.sub(r"\n(?:Phase \(PH1\)|Loop Guard \(LG1\)):[^\n]+$", "", tail)
        if re.search(r"(?:^|\n)Command exited with code -?[1-9]\d{0,4}$", tail):
            return "command_exit"
        if re.search(r"(?:^|\n)Command timed out after [^\n]+$", tail):
            return "timeout"
    if re.match(r"(?:Permission Gate|Hygiene|Token Economy|Loop Guard|Anchor Guard|Locate-first)\b", head, re.I):
        return "gate_rejection"
    if tool == "piread" and re.match(r"piread: hits must be\b", head, re.I):
        return "invalid_hits"
    if re.match(r"(?:piread: (?:hits|offset/limit|path)\b|Validation failed\b)", head, re.I):
        return "invalid_arguments"
    if re.match(r"ENOENT\b", head):
        return "path_missing"
    if tool == "piedit" and re.match(r"Could not find (?:the exact text|edits\[)", head):
        return "edit_anchor_missing"
    return "unclassified"


def evaluate(messages, cwd, retry_outcomes=None):
    calls = {}
    done = []
    successful_candidates = []
    recent_failures = Counter()
    last_failure_kind = {}
    retried = {}
    recovered = set()
    flags = Counter(tasks=1)
    categories = Counter()
    latest_stop = None
    latest_status = set()
    failed_edits = {}
    same_check = {}
    check_epoch = 0
    order = 0
    for message in messages:
        role = message.get("role")
        if role == "assistant":
            order += 1
            latest_stop = message.get("stopReason")
            latest_status = set(message.get("status_signals", ())) if latest_stop == "stop" else set()
            if latest_stop in {"error", "aborted"}:
                flags["tasks_with_provider_error"] = 1
            parts = [part for part in message.get("content") or []
                     if isinstance(part, dict) and part.get("type") == "toolCall"]
            # Do not infer unchanged inputs across edits, arbitrary shells, browser
            # actions, workers, or any other tool with unproven side effects.
            if any(part.get("name") not in READ and not (
                part.get("name") in SHELL and isinstance(part.get("arguments"), dict)
                and repeatable_shape(part["arguments"].get("command"))) for part in parts):
                check_epoch += 1
                same_check.clear()
            for part in parts:
                if not isinstance(part, dict) or part.get("type") != "toolCall" or not isinstance(part.get("id"), str):
                    continue
                tool = part.get("name")
                if not isinstance(tool, str):
                    continue
                args = part.get("arguments")
                if not isinstance(args, dict):
                    args = None
                label = category(tool)
                categories[label] += 1
                path = (args or {}).get("path")
                if label == "shell":
                    shell_path = literal_shell_write((args or {}).get("command"))
                    if shell_path is not None:
                        label, path = "edit", shell_path
                        # Keep workload category as shell; track recognized writes separately.
                path = os.path.normpath(os.path.join(cwd, path)) if isinstance(path, str) and path else None
                digest = None
                if args is not None:
                    digest = sha256(json.dumps((tool, args), sort_keys=True).encode()).digest()
                    if recent_failures[digest]:
                        flags["tasks_with_exact_retry"] = 1
                        retried.setdefault(digest, (label, last_failure_kind[digest], order))
                    if recent_failures[digest] >= 2:
                        flags["tasks_with_retry_loop"] = 1
                check = check_type((args or {}).get("command")) if label == "shell" else None
                candidate = tool in SHELL and shell_mutation_candidate((args or {}).get("command"))
                if candidate:
                    flags["shell_mutation_candidates"] += 1
                    flags["tasks_with_shell_mutation_candidate"] = 1
                calls[part["id"]] = (label, path, digest, check, order, check_epoch,
                                      bool(check and repeatable_shape((args or {}).get("command"))), candidate)
        elif role == "toolResult":
            entry = calls.pop(message.get("toolCallId"), None)
            if entry is None:
                flags["unknown_tool_results"] += 1
                continue
            label, path, digest, check, batch, epoch, simple, candidate = entry
            failed = message.get("isError")
            if not isinstance(failed, bool):
                flags["unknown_tool_results"] += 1
                continue
            if candidate:
                flags["shell_mutation_candidates_failed" if failed else "shell_mutation_candidates_successful"] += 1
                if not failed:
                    successful_candidates.append(batch)
            if failed:
                flags["tasks_with_tool_error"] = 1
            if label == "edit" and path is not None:
                if failed:
                    failed_edits[path] = batch
                elif failed_edits.get(path, batch) < batch:
                    flags["tasks_with_failed_edit_recovered_same_path"] = 1
                    failed_edits.pop(path)
            if digest is not None:
                if failed:
                    recent_failures[digest] += 1
                    last_failure_kind[digest] = message.get("retry_failure_kind", "unclassified")
                else:
                    if recent_failures.pop(digest, 0):
                        flags["tasks_with_exact_retry_recovered"] = 1
                    if digest in retried and batch >= retried[digest][2]:
                        recovered.add(digest)
            if check and not failed:
                flags["successful_checks"] += 1
            if simple and digest is not None and epoch == check_epoch:
                if failed:
                    same_check.pop(digest, None)
                else:
                    flags["eligible_simple_successes"] += 1
                    prior = same_check.get(digest)
                    if prior is not None and prior < batch:
                        flags["exact_repeat_candidates"] += 1
                        flags["tasks_with_repeat_check_candidates"] = 1
                        flags["repeat_check_result_bytes"] += message.get("result_bytes", 0)
                        elapsed = message.get("duration_ms")
                        if type(elapsed) is int:
                            flags["repeat_checks_with_duration"] += 1
                            flags["repeat_check_duration_ms"] += elapsed
                    same_check[digest] = batch
            if label in {"edit", "read"} or check:
                done.append((label, path, check, batch, failed))
    if retry_outcomes is not None:
        for digest, (label, kind, _) in retried.items():
            outcome = "later_exact_success" if digest in recovered else "no_later_exact_success"
            retry_outcomes[label, kind, outcome] += 1
    flags["shell_mutation_candidates_unobserved"] = flags["shell_mutation_candidates"] - flags["shell_mutation_candidates_successful"] - flags["shell_mutation_candidates_failed"]
    if successful_candidates:
        later = any(check and not failed and batch > max(successful_candidates) for _, _, check, batch, failed in done)
        flags["tasks_with_successful_shell_candidate_later_check" if later else "tasks_with_successful_shell_candidate_no_observed_check"] = 1
    flags["tool_tasks"] = int(bool(categories))
    completed = latest_stop == "stop"
    flags["completed" if completed else "incomplete"] = 1
    if completed and flags["tasks_with_provider_error"]:
        flags["tasks_with_provider_error_then_normal_stop"] = 1
    edits = [(path, batch) for label, path, _, batch, failed in done if label == "edit" and not failed]
    if not completed or not edits:
        return flags, categories
    flags["completed_with_edit"] = 1
    last_edit = max(batch for _, batch in edits)
    checks = [(batch, failed) for _, _, check, batch, failed in done if check]
    after = [failed for batch, failed in checks if batch > last_edit]
    if not after:
        flags["edit_tasks_with_no_later_check"] = 1
        if checks and all(batch < last_edit for batch, _ in checks):
            flags["edit_tasks_checked_before_last_edit_only"] = 1
            extensions = {Path(path).suffix.lower() for path, batch in edits if path is not None and batch == last_edit}
            kind = "code" if extensions & CODE else "docs" if extensions and extensions <= DOCS else "other"
            flags["stale_check_final_edit_" + kind] = 1
            signal = "qualification" if "qualified" in latest_status else (
                "pass_language" if "pass_language" in latest_status else "no_telltale_language")
            flags["stale_check_" + signal] = 1
            if signal == "pass_language" and kind == "code":
                flags["stale_code_check_pass_language"] = 1
    elif all(after):
        flags["edit_tasks_with_later_failed_check_only"] = 1
        if latest_status == {"pass_language"}:
            flags["later_failed_check_pass_language"] = 1
    else:
        flags["edit_tasks_with_later_passed_check"] = 1

    # Use call order, not tool-result order; batch-parallel calls cannot verify each other.
    paths = defaultdict(list)
    for path, batch in edits:
        if path is not None:
            paths[path].append(batch)
    reread = any(label == "read" and not failed and path in paths and min(paths[path]) < batch
                 for label, path, _, batch, failed in done)
    if reread:
        flags["edit_tasks_with_same_file_reread"] = 1
        reedit = any(label == "read" and not failed and path in paths and min(paths[path]) < batch < max(paths[path])
                     for label, path, _, batch, failed in done)
        flags["edit_tasks_with_reread_then_reedit" if reedit else "edit_tasks_with_no_observed_reedit"] = 1
    return flags, categories


def scan(root, start, end, per_task=False):
    counters = Counter()
    tools = Counter()
    rows = []
    files = Counter()
    retry_outcomes = Counter()
    if not root.is_dir() or root.is_symlink() or start >= end:
        raise ValueError("Select a regular session directory and an increasing time window.")
    for path in sorted(root.rglob("*.jsonl")):
        if path.is_symlink() or not path.is_file() or path.stat().st_mtime < start:
            continue
        # Follow the last recorded message's ancestry; do not merge branch siblings.
        nodes = {}
        messages = []
        cwd = ""
        for row in records(path):
            try:
                at = stamp(row.get("timestamp"))
            except (ValueError, TypeError, AttributeError):
                continue
            if at >= end:
                continue
            if row.get("type") == "session":
                cwd = row.get("cwd") if isinstance(row.get("cwd"), str) else ""
            row_id = row.get("id")
            parent = row.get("parentId")
            message = row.get("message")
            reduced = None
            if at >= start and isinstance(message, dict):
                role = message.get("role")
                reduced = {"role": role}
                if role == "assistant":
                    reduced["stopReason"] = message.get("stopReason")
                    reduced["content"] = [
                        part for part in (message.get("content") or [])
                        if isinstance(part, dict) and part.get("type") == "toolCall"]
                    if reduced["stopReason"] == "stop":
                        reduced["status_signals"] = final_status([
                            part["text"][:4096] for part in (message.get("content") or [])
                            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str)
                        ][:8])
                elif role == "toolResult":
                    reduced.update(toolCallId=message.get("toolCallId"), isError=message.get("isError"))
                    if reduced["isError"] is True:
                        reduced["retry_failure_kind"] = retry_failure_kind(message)
                    if message.get("toolName") in SHELL:
                        reduced["result_bytes"] = sum(len(part["text"].encode("utf-8", errors="replace"))
                            for part in (message.get("content") or [])
                            if isinstance(part, dict) and isinstance(part.get("text"), str))
                        fields = message.get("structuredContent")
                        if not isinstance(fields, dict):
                            fields = message.get("details")
                        duration = fields.get("wall_time_seconds") if isinstance(fields, dict) else None
                        if type(duration) in (int, float) and math.isfinite(duration) and 0 <= duration < 86_400:
                            reduced["duration_ms"] = round(duration * 1000)
                messages.append((row_id, reduced))
            if isinstance(row_id, str):
                nodes[row_id] = (parent if isinstance(parent, str) else None, reduced)
        if not messages:
            continue
        files["files_seen"] += 1
        if not any(isinstance(row_id, str) for row_id, _ in messages):
            files["legacy_linear_files"] += 1
            selected = [message for _, message in messages]
        else:
            leaf = messages[-1][0]
            if not isinstance(leaf, str):
                files["mixed_schema_files_excluded"] += 1
                continue
            selected = []
            seen = set()
            while leaf is not None:
                if leaf in seen or leaf not in nodes:
                    break
                seen.add(leaf)
                leaf, message = nodes[leaf]
                if message is not None:
                    selected.append(message)
            if leaf is not None:
                files["broken_ancestry_files_excluded"] += 1
                continue
            files["ancestry_files_included"] += 1
            files["off_branch_messages_excluded"] += len(messages) - len(selected)
            selected.reverse()

        groups = []
        current = None
        prefix = False
        for message in selected:
            role = message.get("role")
            if role == "user":
                if current:
                    groups.append(current)
                current = []
            elif current is not None:
                current.append(message)
            elif role in {"assistant", "toolResult"}:
                prefix = True
        counters["initial_uncaptured"] += int(prefix)
        if current:
            groups.append(current)
        for task in groups:
            if not any(message.get("role") == "assistant" for message in task):
                continue
            metrics, steps = evaluate(task, cwd, retry_outcomes)
            counters.update(metrics)
            tools.update(steps)
            if per_task:
                rows.append({"task": len(rows) + 1, "tool_calls": sum(steps.values()),
                             "signals": [key for key, value in metrics.items()
                                         if value and key not in {"tasks", "tool_tasks", "completed"}]})
    report = {"files": dict(files), "signals": {key: counters[key] for key in FIELDS}, "tool_calls": dict(tools)}
    report["retry_outcomes"] = [
        {"tool": label, "failure_kind": kind, "outcome": outcome, "signatures": count}
        for (label, kind, outcome), count in sorted(retry_outcomes.items())
    ]
    if per_task:
        report["task_rows"] = rows
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sessions", type=Path, default=Path.home() / ".pi/agent/sessions")
    cli.add_argument("--from", dest="start", type=stamp, required=True)
    cli.add_argument("--until", dest="end", type=stamp, required=True)
    cli.add_argument("--per-task", action="store_true", help="Include anonymous, fixed-label rows.")
    args = cli.parse_args()
    try:
        print(json.dumps(scan(args.sessions, args.start, args.end, args.per_task), sort_keys=True))
    except (OSError, ValueError):
        cli.error("Could not read that session directory or window.")
