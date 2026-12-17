/**
 * Pane-failure error row.
 *
 * Defect history: when a subagent restart ended in a Rex pane-not-found
 * failure, the raw multiplexer error ("block target not found") was sanitized
 * out of every surface, so nothing recorded the multiplexer's own words.
 * The first fix showed the raw text as a TUI error row; the current
 * requirement suppresses that row — raw multiplexer wording is
 * user-facing noise in the TUI (the model-facing loss result already
 * describes the failure), so the entry is stored for the log only.
 *
 * Contract under test:
 * - a pane-not-found restart failure emits a custom message typed
 *   subagent_pane_error, display:false — persisted in the session log
 *   for model/debug value but hidden from the TUI (pi's documented
 *   display semantics: false = "hidden entirely") — with triggerTurn
 *   falsy, and content that carries the [pi-subagents] tag and the RAW
 *   "block target not found" text (from the error's stderr when present);
 * - finalizeLostSubagent emits that row on its restart-failure catch while
 *   keeping the existing loss-result delivery;
 * - the subagent_pane_error renderer stays registered so history sessions
 *   whose rows were written display:true still render; it draws an
 *   error-colored row prefixed "Error: " — the same shape as the provider
 *   error row.
 */
import "./test-env.ts";
import { missingBlock, rexBlock } from "./rex-fixture.ts";

import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { writeSubagentLoadout } from "../../extensions/subagents/session.ts";
import { __test__ } from "../../extensions/subagents/runtime.ts";

delete process.env.PI_SUBAGENT_ALLOWED;
delete process.env.PI_SUBAGENT_AGENT;

/** execFile-shaped Rex failure, as Rex split rejects with it. */
function paneNotFoundErr(): Error {
  return missingBlock(rexBlock(424242), "split");
}

type SentMessage = {
  msg: Record<string, unknown>;
  opts: Record<string, unknown> | undefined;
};

function recordingPi() {
  const sent: SentMessage[] = [];
  return {
    sent,
    sendMessage(msg: Record<string, unknown>, opts?: Record<string, unknown>) {
      sent.push({ msg, opts });
    },
    registerEntryRenderer() {},
    registerMessageRenderer() {},
  };
}

function writeSessionFixture(dir: string): string {
  const file = join(dir, "child.jsonl");
  const lines = [
    JSON.stringify({ type: "session", id: "sess-fixture-pane-err", cwd: dir }),
    JSON.stringify({
      type: "message",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Partial analysis done." }],
        usage: { cost: { total: 0.01 } },
      },
    }),
  ];
  writeFileSync(file, lines.join("\n") + "\n", "utf8");
  return file;
}

function fakeRunning(sessionFile: string, cwd: string, artifactDir: string) {
  return {
    id: "pane-err-1",
    name: "mapmaker",
    task: "do a thing",
    agent: "worker",
    surface: "%424242",
    startTime: Date.now() - 60_000,
    sessionFile,
    interactive: false,
    autoExit: true,
    cwd,
    parentArtifactDir: artifactDir,
    statusState: { source: "pi", startTimeMs: Date.now() - 60_000, currentKind: "running" },
  } as never;
}

const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10));
};

describe("pane-failure error row", () => {
  beforeEach(() => {
    __test__.resetChannelState();
    __test__.setUiContext(null);
  });
  afterEach(() => {
    __test__.resetChannelState();
    __test__.setUiContext(null);
    mock.restoreAll();
  });

  it("reportPaneErrorRow stores the raw pane error in the log, hidden from the TUI", () => {
    const pi = recordingPi();
    __test__.reportPaneErrorRow(pi as never, paneNotFoundErr(), `restart of "mapmaker" failed`);

    assert.equal(pi.sent.length, 1, "one message sent");
    const { msg, opts } = pi.sent[0];
    assert.equal(msg.customType, "subagent_pane_error");
    assert.equal(msg.display, false, "stored in the log, not rendered in the TUI");
    assert.match(String(msg.content), /^\[pi-subagents\] restart of "mapmaker" failed: /);
    assert.match(String(msg.content), /no open block has ID "block:00000000-0000-4000-8000-000000424242"/);
    assert.equal((opts as Record<string, unknown> | undefined)?.triggerTurn ?? false, false);
  });

  it("prefers the error's stderr and falls back to its message", () => {
    const pi = recordingPi();
    const noStderr = new Error("Rex block missing");
    __test__.reportPaneErrorRow(pi as never, noStderr, "ctx");
    assert.match(String(pi.sent[0].msg.content), /Rex block missing/);
  });

  it("finalizeLostSubagent emits the row on a pane-not-found restart failure and still delivers the loss", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pane-err-finalize-"));
    const sessionFile = writeSessionFixture(dir);
    writeSubagentLoadout(sessionFile, {
      agent: "worker",
      toolAllowlist: null,
      model: null,
      thinking: null,
      systemPromptMode: null,
      identity: null,
      spawnable: null,
      autoExit: true,
      cwd: dir,
      agentDir: null,
    } as never);
    const artifactDir = join(dir, "artifacts");
    mkdirSync(artifactDir, { recursive: true });
    const running = fakeRunning(sessionFile, dir, artifactDir);
    const pi = recordingPi();
    // Silence the diagnostic toast's no-UI console fallback for clean output.
    mock.method(console, "error", () => {});

    __test__.finalizeLostSubagent(pi as never, running, "pane_lost", {
      restart: async () => {
        throw paneNotFoundErr();
      },
    } as never);
    await settle();

    const paneRows = pi.sent.filter((s) => s.msg.customType === "subagent_pane_error");
    assert.equal(paneRows.length, 1, "exactly one pane-error row");
    assert.match(String(paneRows[0].msg.content), /no open block has ID "block:00000000-0000-4000-8000-000000424242"/);

    const loss = pi.sent.filter((s) => s.msg.customType === "subagent_result");
    assert.ok(loss.length >= 1, "loss result still delivered");
  });

  it("renderer draws an error-colored row prefixed Error:", () => {
    const theme = { fg: (color: string, text: string) => `<${color}>${text}` };
    const renderer = __test__.renderSubagentPaneError(
      { content: `[pi-subagents] restart of "mapmaker" failed: no open block has ID "block:00000000-0000-4000-8000-000000424242"` } as never,
      {} as never,
      theme as never,
    );
    assert.ok(renderer, "renderer produced a component");
    const lines = renderer.render(200);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^<error>Error: \[pi-subagents\] restart of "mapmaker" failed: no open block has ID "block:00000000-0000-4000-8000-000000424242"$/);
  });
});
