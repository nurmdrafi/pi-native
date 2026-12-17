import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from read_edit_recovery import scan, stamp


class RecoveryTest(unittest.TestCase):
    def test_session_retries_and_one_to_one_coverage(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            (root / "sessions").mkdir()
            (root / ".cache/errors").mkdir(parents=True)
            path = root / "sessions/example.jsonl"
            Path(str(path) + ".loadout.json").write_text('{"toolAllowlist":"piread,piedit"}')
            ts = lambda n: f"2026-12-17T10:00:{n:02}Z"
            def edit(i, path):
                return {"role": "assistant", "content": [{"type": "toolCall", "name": "piedit",
                        "id": str(i), "arguments": {"path": path}}]}
            def result(tool, text, i=None, error=True):
                return {"role": "toolResult", "toolName": tool, "toolCallId": str(i),
                        "isError": error, "content": [{"text": text}]}
            rows = [
                {"type": "session", "timestamp": ts(1), "cwd": "/PRIVATE_workspace"},
                *({"timestamp": ts(t), "message": m} for t, m in [
                    (2, result("piread", "piread: hits cannot combine with offset/limit.")),
                    (3, result("piread", "piread: hits cannot combine with offset/limit.")),
                    (4, edit(1, "./PRIVATE_file")),
                    (5, result("piedit", "Could not find edits[3] in PRIVATE_file.", 1)),
                    (6, edit(2, "PRIVATE_other")),
                    (7, result("piedit", "applied", 2, False)),
                    (8, edit(3, "/PRIVATE_workspace/PRIVATE_file")),
                    (9, result("piedit", "applied", 3, False)),
                    (10, edit(4, "PRIVATE_file")),
                    (11, result("piedit", "Found 2 occurrences of the text.", 4)),
                    (12, {"role": "user", "content": "PRIVATE"}),
                    (13, edit(5, "PRIVATE_file")),
                    (14, result("piedit", "applied", 5, False)),
                    (15, result("piread", "out of window")),
                ]),
            ]
            path.write_text("\n".join(map(json.dumps, rows)))
            (root / ".cache/errors/tool.ndjson").write_text(json.dumps(
                {"ts": ts(3), "tool": "piread", "kind": "invalid_arguments"}) + "\n")
            result_counts = scan(root, stamp(ts(1)), stamp(ts(15)))
            self.assertEqual(result_counts, {"restricted_new_session": {
                "piread_results": 2, "mixed_reads": 2, "mixed_reads_approx_ledger_matches": 1,
                "piedit_results": 5, "missing_anchors": 1, "ambiguous_anchors": 1,
                "anchor_incidents": 2, "first_same_path_retries": 1, "first_retry_successes": 1,
            }})
            self.assertNotIn("PRIVATE", json.dumps(result_counts))


if __name__ == "__main__":
    unittest.main()
