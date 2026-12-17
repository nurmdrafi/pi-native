import assert from "node:assert/strict";
import test from "node:test";

import { buildHandoffConversation } from "../../extensions/handoff/runtime.ts";

const stamp = "2026-12-18T00:00:00.000Z";
const entry = (id, parentId, type, data) => ({ id, parentId, type, timestamp: stamp, ...data });
const message = (id, parentId, role, text) => entry(id, parentId, "message", {
  message: { role, content: [{ type: "text", text }], timestamp: Date.parse(stamp) },
});

test("handoff keeps the checkpoint and pending verification, not dropped or replaced text", () => {
  const text = buildHandoffConversation([
    message("old", null, "user", "Summarized raw request"),
    message("keep", "old", "user", "Keep this user constraint"),
    message("priorRaw", "keep", "toolResult", "Superseded check output"),
    message("drop", "priorRaw", "toolResult", "Omitted tool result"),
    entry("compact", "drop", "compaction", {
      firstKeptEntryId: "keep",
      tokensBefore: 8192,
      summary: "Constraints: keep the API stable. Verification: typecheck remains pending.",
    }),
    entry("replace", "compact", "context_edit", {
      targetId: "priorRaw", replacement: { content: [{ type: "text", text: "Filtered check output" }] },
    }),
    entry("remove", "replace", "context_edit", { targetId: "drop", replacement: null }),
    message("next", "remove", "user", "Run the check after the final edit"),
  ]);
  assert.match(text, /keep the API stable\. Verification: typecheck remains pending/);
  assert.match(text, /Keep this user constraint[\s\S]*Filtered check output[\s\S]*Run the check after the final edit/);
  assert.doesNotMatch(text, /Summarized raw request|Superseded check output|Omitted tool result/);
});

test("handoff serializes only the active branch and leaves custom messages out", () => {
  const text = buildHandoffConversation([
    message("start", null, "user", "Active task"),
    message("sibling", "start", "user", "Unused sibling"),
    entry("branch", "start", "branch_summary", { summary: "Do not push changes.", fromId: "sibling" }),
    entry("custom", "branch", "custom_message", { customType: "test", display: false, content: "Extension-only context" }),
    message("leaf", "custom", "user", "Check the result"),
  ]);
  assert.match(text, /Active task[\s\S]*Do not push changes[\s\S]*Check the result/);
  assert.doesNotMatch(text, /Unused sibling|Extension-only context/);
  assert.equal(buildHandoffConversation([]), "");
});
