"""Local, aggregate-only reader/edit retry and logger coverage audit."""
import argparse
from collections import Counter, defaultdict, deque
from datetime import datetime
import json
import os
from pathlib import Path
import re

CLASSES = (
    ("piread", "invalid_arguments", "mixed_reads", re.compile(r"^piread: hits cannot combine")),
    ("piedit", "edit_anchor_missing", "missing_anchors", re.compile(r"^Could not find (?:the exact text|edits\[)")),
    ("piedit", "edit_anchor_duplicate", "ambiguous_anchors", re.compile(r"^Found \d+ occurrences")),
)


def stamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("timestamps must specify a timezone")
    return parsed.timestamp()


def records(path):
    with path.open(encoding="utf-8", errors="replace") as file:
        for line in file:
            try:
                record = json.loads(line)
                if isinstance(record, dict):
                    yield record
            except ValueError:
                continue


def scan(root, start, end):
    if start >= end:
        raise ValueError("start must precede end")
    counts = defaultdict(Counter)
    observed = defaultdict(list)
    for path in (root / "sessions").rglob("*.jsonl"):
        if path.is_symlink() or not path.is_file():
            continue
        if path.stat().st_mtime < start:
            continue
        cohort = "unmarked"
        try:
            sidecar_path = Path(str(path) + ".loadout.json")
            if sidecar_path.is_symlink():
                raise OSError("linked sidecar")
            with sidecar_path.open() as file:
                sidecar = json.load(file)
            cohort = "restricted" if sidecar.get("toolAllowlist") else "unrestricted"
        except (OSError, ValueError, AttributeError):
            pass
        cwd, child = "", cohort
        calls, pending = {}, {}
        for row in records(path):
            try:
                at = stamp(row["timestamp"])
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
            if row.get("type") == "session":
                cwd = row.get("cwd") or ""
                child = cohort
                if cohort == "restricted":
                    child += "_new_session" if at >= start else "_existing_session"
            if not start <= at < end:
                continue
            m = row.get("message")
            if not isinstance(m, dict):
                continue
            role = m.get("role")
            if role == "user":
                pending.clear()
            elif role == "assistant":
                for block in m.get("content") or []:
                    if not isinstance(block, dict) or block.get("type") != "toolCall" or block.get("name") != "piedit":
                        continue
                    args = block.get("arguments")
                    target = args.get("path") if isinstance(args, dict) else None
                    if isinstance(target, str) and isinstance(block.get("id"), str):
                        calls[block["id"]] = os.path.normpath(os.path.join(cwd, target))
            elif role == "toolResult":
                tool = m.get("toolName")
                if tool not in ("piread", "piedit"):
                    continue
                c = counts[child]
                c[tool + "_results"] += 1
                failed = m.get("isError") is True
                head = next((b["text"][:256] for b in m.get("content") or []
                             if isinstance(b, dict) and isinstance(b.get("text"), str)), "")
                result = next(((kind, label) for name, kind, label, pattern in CLASSES
                               if failed and name == tool and pattern.match(head)), None)
                if result:
                    kind, label = result
                    c[label] += 1
                    observed[(tool, kind)].append((at, child, label))
                if tool != "piedit":
                    continue
                target = calls.pop(m.get("toolCallId"), None)
                if target is None:
                    continue
                prior = pending.pop(target, None)
                if prior is not None and 0 <= at - prior <= 300:
                    c["first_same_path_retries"] += 1
                    c["first_retry_successes"] += not failed
                elif result:
                    c["anchor_incidents"] += 1
                    pending[target] = at

    ledger = defaultdict(list)
    ledger_path = root / ".cache/errors/tool.ndjson"
    if not ledger_path.is_symlink() and ledger_path.is_file():
        for entry in records(ledger_path):
            try:
                at = stamp(entry["ts"])
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
            if start - 2 <= at < end + 2:
                ledger[(entry.get("tool"), entry.get("kind"))].append(at)
    for key, sample in observed.items():
        queue = deque(sorted(ledger[key]))
        for at, cohort, label in sorted(sample):
            while queue and queue[0] < at - 2:
                queue.popleft()
            if queue and queue[0] <= at + 2:
                queue.popleft()
                counts[cohort][label + "_approx_ledger_matches"] += 1
    return dict(counts)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--agent-dir", type=Path, default=Path.home() / ".pi/agent")
    cli.add_argument("--from", dest="start", type=stamp, required=True)
    cli.add_argument("--until", dest="end", type=stamp, required=True)
    args = cli.parse_args()
    if not (args.agent_dir / "sessions").is_dir():
        cli.error("session directory does not exist")
    print(json.dumps(scan(args.agent_dir, args.start, args.end), indent=2, sort_keys=True))
