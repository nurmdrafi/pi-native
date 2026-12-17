/**
 * Cap on the child's final message embedded in a delivered result.
 *
 * Defect: the delivered result carried the child's entire final assistant
 * message verbatim with no length cap — the largest uncontrollable
 * parent-token cost in a wave of children (the durable history caps its
 * summary field, delivery did not).
 *
 * Contract under test:
 * - a summary within the limit passes through unchanged, no marker;
 * - an oversized summary is cut at a line boundary near the limit and ends
 *   with a truncation marker naming the shown and total sizes;
 * - every delivery branch (success, non-zero exit, pane lost, cancelled)
 *   embeds the capped summary.
 */
// Scrub inherited child-identity env and redirect the durable inbox BEFORE any
// extension import loads — every invocation style must get the same isolation.
import "./test-env.ts";

import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { default: subagentsExtension, __test__ } = await import("../../extensions/subagents/runtime.ts");

const { resolveResultPresentation, capResultSummary } = __test__;

const LONG = Array.from({ length: 400 }, (_, i) => `line-${i} ${"x".repeat(40)}`).join("\n");

describe("capResultSummary", () => {
  it("passes a short summary through unchanged", () => {
    assert.equal(capResultSummary("did the thing"), "did the thing");
  });

  it("caps an oversized summary at a line boundary with a truncation marker", () => {
    const out = capResultSummary(LONG);
    assert.ok(out.length < LONG.length);
    assert.ok(out.length < 2400);
    assert.match(out, /truncated: first \d+ of \d+ chars/);
    // The kept head is a prefix of the original, cut at a line boundary.
    const markerAt = out.indexOf("\n\n… [summary truncated");
    assert.ok(markerAt > 0);
    const head = out.slice(0, markerAt);
    assert.ok(LONG.startsWith(head));
    assert.ok(!head.endsWith("\n"));
  });
});

describe("resolveResultPresentation caps the embedded summary", () => {
  const base = { exitCode: 0, elapsed: 1000, sessionFile: "/tmp/s.jsonl", sessionId: "s1" };

  it("success branch", () => {
    const out = resolveResultPresentation({ ...base, summary: LONG }, "w1");
    assert.ok(out.length < 2800);
    assert.match(out, /truncated: first \d+ of \d+ chars/);
  });

  it("non-zero exit branch", () => {
    const out = resolveResultPresentation({ ...base, exitCode: 3, summary: LONG }, "w1");
    assert.match(out, /truncated: first \d+ of \d+ chars/);
  });

  it("pane_lost branch", () => {
    const out = resolveResultPresentation({ ...base, error: "pane_lost", summary: LONG }, "w1");
    assert.match(out, /truncated: first \d+ of \d+ chars/);
  });

  it("cancelled_by_parent branch", () => {
    const out = resolveResultPresentation(
      { ...base, error: "cancelled_by_parent", summary: LONG },
      "w1",
    );
    assert.match(out, /truncated: first \d+ of \d+ chars/);
  });

  it("keeps a short summary verbatim with no marker", () => {
    const out = resolveResultPresentation({ ...base, summary: "all good" }, "w1");
    assert.ok(out.includes("all good"));
    assert.ok(!out.includes("truncated"));
  });
});

describe("resolveResultPresentation avoids automatic reply loops", () => {
  const base = { exitCode: 0, elapsed: 1000, summary: "all done" };
  it("does not invite another turn after successful completion", () => {
    const text = resolveResultPresentation(base, "worker");
    assert.match(text, /completed/);
    assert.doesNotMatch(text, /subagent_message|follow up/i);
  });
  it("truncated success stays informational and still locates the full summary", () => {
    const text = resolveResultPresentation({ ...base, summary: LONG }, "worker");
    assert.match(text, /Full summary is in the child session/);
    assert.doesNotMatch(text, /resume the child|subagent_message|follow up/i);
  });
  it("does not recommend another provider attempt after automatic resumes failed", () => {
    const text = resolveResultPresentation({
      ...base, exitCode: 1, errorMessage: "429 rate limit", autoResumeCount: 2,
    }, "worker");
    assert.match(text, /2 automatic resumes/);
    assert.match(text, /Review the failure before retrying/);
    assert.doesNotMatch(text, /subagent_message|re-spawn/i);
  });
  it("keeps the explicit recovery path for an interrupted child", () => {
    const text = resolveResultPresentation({ ...base, error: "pane_lost" }, "worker");
    assert.match(text, /subagent_message/);
  });
});

describe("expanded worker result cards", () => {
  type Render = (message: unknown, options: unknown, theme: unknown) => { render(width: number): string[] };
  const renderers = new Map<string, Render>();
  const noop = () => {};
  subagentsExtension({
    on: noop, registerCommand: noop, registerEntryRenderer: noop, registerShortcut: noop,
    registerTool: noop, registerMessageRenderer: (name: string, render: Render) => renderers.set(name, render),
  } as never);
  const theme = { fg: (_color: string, text: string) => text, bg: (_color: string, text: string) => text,
    bold: (text: string) => text };
  const details = { name: "worker", elapsed: 1000, sessionFile: "/tmp/fixture-worker.jsonl" };
  const oldInvite = '\n\nFollow up with subagent_message({ name: "worker", message: "…" })';
  const render = (content: string, extra: Record<string, unknown>) =>
    renderers.get("subagent_result")!({ content, details: { ...details, ...extra } }, { expanded: true }, theme)
      .render(100).join("\n");

  it("does not suggest a new turn after success, cancellation, exhausted retry, or an inbox FYI", () => {
    const cases = [
      ["Sub-agent \"worker\" completed (1s).\n\nDone." + oldInvite, { exitCode: 0 }],
      ["Cancelled by parent." + oldInvite, { exitCode: 1, synthesized: "cancelled_by_parent" }],
      ["Review the failure before retrying.", { exitCode: 1, errorMessage: "429" }],
      ["Yesterday's result (informational)." + oldInvite, { exitCode: 1, contextOnly: true }],
    ] as const;
    for (const [content, extra] of cases) {
      const text = render(content, extra);
      assert.doesNotMatch(text, /Follow up|subagent_message/);
      assert.match(text, /Session file:/);
    }
  });

  it("retains the explicit recovery command for an ordinary failure", () => {
    assert.match(render("Failed." + oldInvite, { exitCode: 1 }), /Follow up:.*subagent_message/);
  });
});
