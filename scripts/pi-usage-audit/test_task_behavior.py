import json
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from task_behavior import shell_mutation_candidate, literal_shell_write, check_type, evaluate, final_status, repeatable_shape, retry_failure_kind, scan, stamp


def assistant(*calls, stop="toolUse"):
    return {"role": "assistant", "stopReason": stop, "content": [
        {"type": "toolCall", "id": key, "name": name, "arguments": args}
        for key, name, args in calls]}


def result(key, error=False):
    return {"role": "toolResult", "toolCallId": key, "isError": error}


class TaskBehaviorTest(unittest.TestCase):
    def test_check_detection(self):
        for command, expected in [
            ("cd repo && timeout 30 npm run test:unit -- one", "test"),
            ("npx --no-install tsc --noEmit", "typecheck"),
            ("git diff --check", "diff-check"),
            ("git diff --stat", None),
            ("npm test || true", None),
            ("npm test | cat", None),
            ("echo 'npm test'", None),
            ("eslint --fix src", None),
        ]:
            self.assertEqual(check_type(command), expected, command)

    def test_recognized_shell_write_is_conservative_and_requires_success(self):
        command = "cat > src/example.ts <<'EOF'\nconst x = 1;\nEOF"
        self.assertEqual(literal_shell_write(command), "src/example.ts")
        for invalid in [command + "\ntrue", command.replace("'EOF'", "EOF"),
                        command.replace("src/example.ts", "$TARGET"),
                        command.replace("src/example.ts", "/dev/null"),
                        "python3 - <<'EOF'\nprint('hello')\nEOF"]:
            self.assertIsNone(literal_shell_write(invalid))
        for error in (True, False):
            metrics, categories = evaluate([
                assistant(("e", "superbash", {"command": command})), result("e", error),
                assistant(("c", "superbash", {"command": "npm test"})), result("c"),
                assistant(stop="stop"),
            ], "/work")
            self.assertEqual(metrics["completed_with_edit"], int(not error))
            self.assertEqual(metrics["edit_tasks_with_later_passed_check"], int(not error))
            self.assertEqual(categories["shell"], 2)

    def test_shell_mutation_candidate_is_not_confirmed_edit(self):
        cmd = "python3 - <<'PY'\nPath(x).write_text(y)\nPY"
        self.assertTrue(shell_mutation_candidate(cmd))
        self.assertTrue(shell_mutation_candidate("sed -i '' 's/foo/bar/' x"))
        self.assertFalse(shell_mutation_candidate("git diff --stat"))
        self.assertFalse(shell_mutation_candidate("python3 -c 'print(1)'"))
        m, _ = evaluate([
            assistant(("before", "superbash", {"command": "npm test"})), result("before"),
            assistant(("write", "superbash", {"command": cmd})), result("write"),
            assistant(("fail", "superbash", {"command": cmd})), result("fail", True),
            assistant(("unknown", "superbash", {"command": cmd})),
            assistant(("check", "superbash", {"command": "npm test"})), result("check"),
            assistant(stop="stop"),
        ], "/work")
        self.assertEqual(m["completed_with_edit"], 0)
        self.assertEqual(m["shell_mutation_candidates"], 3)
        self.assertEqual(m["shell_mutation_candidates_successful"], 1)
        self.assertEqual(m["shell_mutation_candidates_failed"], 1)
        self.assertEqual(m["shell_mutation_candidates_unobserved"], 1)
        self.assertEqual(m["tasks_with_successful_shell_candidate_later_check"], 1)

    def test_recovery_retry_and_check_order(self):
        path = {"path": "PRIVATE_target"}
        command = {"command": "npm test"}
        m, _ = evaluate([
            assistant(("before", "superbash", command)), result("before"),
            assistant(("e", "piedit", path)), result("e", True),
            assistant(("e2", "piedit", path)), result("e2", True),
            assistant(("e3", "piedit", path)), result("e3"),
            assistant(("r", "piread", {"path": "/work/PRIVATE_target"})), result("r"),
            assistant(("e4", "piedit", path), ("parallel", "superbash", command)), result("parallel"), result("e4"),
            assistant(stop="stop"),
        ], "/work")
        self.assertEqual(m["completed_with_edit"], 1)
        self.assertEqual(m["tasks_with_exact_retry"], 1)
        self.assertEqual(m["tasks_with_retry_loop"], 1)
        self.assertEqual(m["edit_tasks_with_no_later_check"], 1)
        self.assertEqual(m["edit_tasks_checked_before_last_edit_only"], 0)
        self.assertEqual(m["edit_tasks_with_reread_then_reedit"], 1)
        self.assertNotIn("PRIVATE", json.dumps(m))

    def test_retry_outcomes_distinguish_tool_and_exact_success(self):
        retries = Counter()
        cmd, read = {"command": "PRIVATE command"}, {"path": "PRIVATE path"}
        evaluate([
            assistant(("s1", "superbash", cmd)), dict(result("s1", True), retry_failure_kind="command_exit"),
            assistant(("s2", "superbash", cmd)), result("s2"),
            assistant(("r1", "piread", read)), dict(result("r1", True), retry_failure_kind="invalid_arguments"),
            assistant(("r2", "piread", read)), result("r2", True),
            assistant(("r3", "piread", {"path": "different"})), result("r3"),
            assistant(stop="stop"),
        ], "/work", retries)
        self.assertEqual(retries, {
            ("shell", "command_exit", "later_exact_success"): 1,
            ("read", "invalid_arguments", "no_later_exact_success"): 1,
        })

    def test_earlier_in_flight_success_does_not_count_as_retry_success(self):
        cmd = {"command": "npm test"}
        for succeeds, outcome in ((False, "no_later_exact_success"), (True, "later_exact_success")):
            retries = Counter()
            evaluate([
                assistant(("late", "superbash", cmd), ("failed", "superbash", cmd)),
                dict(result("failed", True), retry_failure_kind="command_exit"),
                assistant(("retry", "superbash", cmd)), result("late"), result("retry", not succeeds),
            ], "/work", retries)
            self.assertEqual(retries, {("shell", "command_exit", outcome): 1})

    def test_retry_failure_kind_only_reports_known_shapes(self):
        def outcome(tool, text, **metadata):
            return retry_failure_kind(dict(toolName=tool, content=[{"type": "text", "text": text}], **metadata))
        self.assertEqual(outcome("superbash", "PRIVATE\nCommand exited with code 1"), "command_exit")
        self.assertEqual(outcome("superbash", "Command exited with code 1\nPRIVATE trailing text"), "unclassified")
        self.assertEqual(outcome("superbash", "PRIVATE", structuredContent={"exit_code": 2}), "command_exit")
        self.assertEqual(outcome("piread", "piread: hits cannot combine with offset/limit."), "invalid_arguments")
        self.assertEqual(outcome("piread", "piread: hits must be a non-empty string PRIVATE"), "invalid_hits")
        self.assertEqual(outcome("piread", "Permission Gate: PRIVATE contents"), "gate_rejection")
        self.assertEqual(outcome("piread", "PRIVATE contents"), "unclassified")

    def test_final_status_is_local_and_conservative(self):
        self.assertEqual(final_status(["Tests passed."]), {"pass_language"})
        self.assertEqual(final_status(["Tests did not pass."]), {"qualified"})
        self.assertEqual(final_status(["Tests passed earlier; not rerun."]), {"qualified"})
        self.assertEqual(final_status(["If tests passed, proceed."]), set())
        self.assertEqual(final_status(["> Tests passed."]), set())
        self.assertEqual(final_status(["```\nTests passed.\n```"]), set())

    def test_code_stale_check_and_exact_retry_recovery(self):
        command = {"command": "npm test"}
        path = {"path": "PRIVATE.ts"}
        final = assistant(stop="stop")
        final["status_signals"] = {"pass_language"}
        metrics, _ = evaluate([
            assistant(("check", "superbash", command)), result("check"),
            assistant(("e1", "piedit", path)), result("e1", True),
            assistant(("e2", "piedit", path)), result("e2"),
            final,
        ], "/work")
        self.assertEqual(metrics["stale_code_check_pass_language"], 1)
        self.assertEqual(metrics["tasks_with_exact_retry_recovered"], 1)
        self.assertEqual(metrics["tasks_with_failed_edit_recovered_same_path"], 1)
        self.assertNotIn("PRIVATE", json.dumps(metrics))

    def test_reuse_audit_never_assumes_a_mutating_chain_is_safe(self):
        self.assertTrue(repeatable_shape("cd repo && npm test"))
        self.assertFalse(repeatable_shape("npm test && touch edited"))
        self.assertFalse(repeatable_shape("npm test || true"))
        self.assertFalse(repeatable_shape("cd $PROJECT && npm test"))
        self.assertFalse(repeatable_shape("git status"))

    def test_repeat_check_boundaries_and_cost_receipts(self):
        cmd = {"command": "npm test", "cwd": "fixture"}
        final = assistant(stop="stop")
        metrics, _ = evaluate([
            assistant(("a", "superbash", cmd)), result("a"),
            assistant(("r", "piread", {"path": "fixture.ts"})), result("r"),
            assistant(("b", "superbash", cmd)), dict(result("b"), result_bytes=110, duration_ms=500),
            assistant(("edit", "piedit", {"path": "fixture.ts"})), result("edit"),
            assistant(("c", "superbash", cmd)), result("c"),
            assistant(("maybe", "superbash", {"command": "git status"})), result("maybe"),
            assistant(("d", "superbash", cmd), ("e", "superbash", cmd)), result("d"), result("e"),
            assistant(("f", "superbash", {**cmd, "cwd": "other"})), result("f"),
            final,
        ], "/work")
        self.assertEqual(metrics["successful_checks"], 6)
        self.assertEqual(metrics["eligible_simple_successes"], 6)
        self.assertEqual(metrics["exact_repeat_candidates"], 1)
        self.assertEqual(metrics["repeat_check_result_bytes"], 110)
        self.assertEqual(metrics["repeat_check_duration_ms"], 500)

    def test_ancestry_excludes_abandoned_branch_and_counts_only_later_check(self):
        with TemporaryDirectory() as d:
            root = Path(d)
            file = root / "private.jsonl"
            ts = "2026-12-17T10:00:00Z"
            rows = [{"timestamp": ts, "type": "session", "id": "header", "cwd": "/PRIVATE"}]
            entries = [
                ("u", None, {"role": "user", "content": "PRIVATE_PROMPT"}),
                ("edit", "u", assistant(("e", "piedit", {"path": "PRIVATE"}))),
                ("result", "edit", result("e")),
                ("abandoned", "result", assistant(stop="aborted")),
                ("kept", "result", assistant(("check", "bash", {"command": "npm test"}))),
                ("checked", "kept", result("check")),
                ("done", "checked", assistant(stop="stop")),
            ]
            rows.extend({"timestamp": ts, "id": key, "parentId": parent, "message": msg} for key, parent, msg in entries)
            file.write_text("\n".join(map(json.dumps, rows)))
            report = scan(root, stamp(ts), stamp("2026-12-18T00:00:00Z"), per_task=True)
            self.assertEqual(report["files"]["off_branch_messages_excluded"], 1)
            self.assertEqual(report["signals"]["completed"], 1)
            self.assertEqual(report["signals"]["tasks_with_provider_error"], 0)
            self.assertEqual(report["signals"]["edit_tasks_with_later_passed_check"], 1)
            self.assertEqual(len(report["task_rows"]), 1)
            self.assertNotIn("PRIVATE", json.dumps(report))


if __name__ == "__main__":
    unittest.main()
