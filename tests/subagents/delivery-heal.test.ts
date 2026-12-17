// Scrub inherited child-identity env and redirect the durable inbox BEFORE any
// extension import loads — every invocation style must get the same isolation.
import "./test-env.ts";
import { fakeRex, missingBlock, rexBlock, rexOffline } from "./rex-fixture.ts";

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { __surfaceTest__ } from "../../extensions/subagents/rex.ts";
import { registerName, writeSubagentLoadout } from "../../extensions/subagents/session.ts";
import { appendSubagentResult, drainSubagentResults } from "../../extensions/subagents/inbox.ts";

// The spawn allowlist is captured when the extension module loads; scrub it
// BEFORE importing the extension so these fixtures are not gated by whatever
// allowlist the environment running this suite inherited.
delete process.env.PI_SUBAGENT_ALLOWED;
delete process.env.PI_SUBAGENT_AGENT;
const subagentsModule = await import("../../extensions/subagents/runtime.ts");
const { __test__ } = subagentsModule;
const subagentsExtension = subagentsModule.default;

// ── fixtures ──

function writeAgentFile(agentsDir: string, name: string, frontmatter: string): void {
  mkdirSync(agentsDir, { recursive: true });
  writeFileSync(join(agentsDir, `${name}.md`), `---\n${frontmatter}\n---\n\nBody.\n`, "utf8");
}

function writeSessionFixture(dir: string, name: string): string {
  const file = join(dir, name);
  const lines = [
    JSON.stringify({ type: "session", id: "sess-fixture", cwd: dir }),
    JSON.stringify({
      type: "message",
      message: { role: "assistant", content: [{ type: "text", text: "Partial work." }] },
    }),
  ];
  writeFileSync(file, lines.join("\n") + "\n", "utf8");
  return file;
}

/** Isolated env: tmp agent home (with one agent def), tmp project cwd. */
function freshRoot(agentName?: string): { agentDir: string; projectDir: string; ctx: unknown } {
  const root = mkdtempSync(join(tmpdir(), "delivery-heal-"));
  const agentDir = join(root, "agent-home");
  const projectDir = join(root, "project");
  mkdirSync(projectDir, { recursive: true });
  if (agentName) writeAgentFile(join(agentDir, "agents"), agentName, `name: ${agentName}\ntools: piread`);
  const ctx = {
    cwd: projectDir,
    sessionManager: {
      getSessionFile: () => join(projectDir, "parent.jsonl"),
      getSessionId: () => "parent-sid",
      getSessionDir: () => projectDir,
    },
  };
  return { agentDir, projectDir, ctx };
}

const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ["PI_SUBAGENT_ALLOWED", "PI_SUBAGENT_AGENT"]) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  __surfaceTest__.setRexRunner(null);
  __test__.runningSubagents.clear();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

// ── spawn tool: final failure must not re-throw verbatim ──

describe("subagent tool final-failure wrap", () => {
  it("wraps launch failures with context instead of re-throwing raw Rex errors", async () => {
    const { agentDir, ctx } = freshRoot("worker");
    savedEnv["PI_CODING_AGENT_DIR"] = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    // Atomic creation means launch failures come from the split itself.
    const fake = fakeRex({ failLaunchFrom: 0, launchError: rexOffline("new") });
    __surfaceTest__.setRexRunner(fake.runner);

    const tools: Record<string, unknown>[] = [];
    subagentsExtension({
      on: () => {},
      registerCommand: () => {},
      registerEntryRenderer() {},
      registerMessageRenderer: () => {},
      registerShortcut: () => {},
      sendUserMessage: () => {},
      sendMessage: () => {},
      getAllTools: () => [],
      registerTool: (t: Record<string, unknown>) => {
        tools.push(t);
      },
      getActiveTools: () => ["subagent"],
      setActiveTools: () => {},
    } as never);
    const tool = tools.find((t) => t.name === "subagent") as { execute: Function };
    assert.ok(tool, "subagent tool registered");

    const validate = (err: Error) => {
      assert.match(err.message, /Failed to launch subagent "w1"/);
      assert.doesNotMatch(err.message, /^Command failed/, "no verbatim Rex re-throw");
      return true;
    };
    await assert.rejects(
      tool.execute("tc1", { agent: "worker", task: "t", name: "w1" }, undefined, undefined, ctx),
      validate,
    );
    // The name/queue reservations the failed launch held must be released:
    // a second spawn reaches its own failure instead of hanging.
    await assert.rejects(
      tool.execute("tc2", { agent: "worker", task: "t", name: "w2" }, undefined, undefined, ctx),
      /Failed to launch subagent "w2"/,
    );
  });

  it("keeps pane-gone stderr out of the launch failure wrap", async () => {
    const { agentDir, ctx } = freshRoot("worker");
    savedEnv["PI_CODING_AGENT_DIR"] = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const fake = fakeRex({ failLaunchFrom: 0, launchError: missingBlock(rexBlock(1), "new") });
    __surfaceTest__.setRexRunner(fake.runner);

    const tools: Record<string, unknown>[] = [];
    subagentsExtension({
      on: () => {},
      registerCommand: () => {},
      registerEntryRenderer() {},
      registerMessageRenderer: () => {},
      registerShortcut: () => {},
      sendUserMessage: () => {},
      sendMessage: () => {},
      getAllTools: () => [],
      registerTool: (t: Record<string, unknown>) => {
        tools.push(t);
      },
      getActiveTools: () => ["subagent"],
      setActiveTools: () => {},
    } as never);
    const tool = tools.find((t) => t.name === "subagent") as { execute: Function };
    assert.ok(tool, "subagent tool registered");

    await assert.rejects(
      tool.execute("tc1", { agent: "worker", task: "t", name: "w1" }, undefined, undefined, ctx),
      (err: Error) => {
        assert.match(err.message, /Failed to launch subagent "w1"/);
        assert.doesNotMatch(err.message, /no open block/, "no multiplexer noise");
        assert.doesNotMatch(err.message, /Command failed/, "no raw execFile text");
        return true;
      },
    );
  });
});

// ── resume flow: unexpected throws become actionable error results ──

describe("resume error containment", () => {
  it("returns an actionable error result when pane creation fails", async () => {
    const { agentDir, projectDir, ctx } = freshRoot("worker");
    savedEnv["PI_CODING_AGENT_DIR"] = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const sessionFile = writeSessionFixture(projectDir, "child.jsonl");
    writeSubagentLoadout(sessionFile, {
      agent: "worker",
      toolAllowlist: "piread",
      model: null,
      thinking: null,
      systemPromptMode: null,
      identity: null,
      spawnable: null,
      autoExit: true,
      cwd: projectDir,
      agentDir: null,
    });
    registerName(join(projectDir, "artifacts", "parent-sid"), "resumee", {
      sessionFile,
      sessionId: "child-sid",
    });

    // The atomic pane creation itself fails — the worst case the execute
    // must contain.
    const fake = fakeRex({ failLaunchFrom: 0, launchError: rexOffline("new") });
    __surfaceTest__.setRexRunner(fake.runner);

    const result = (await __test__.resumeSubagentByName(
      { name: "resumee", message: "continue" },
      ctx as never,
    )) as { content: { text: string }[]; details: { error?: string } };

    const error = result?.details?.error ?? "";
    assert.ok(error, "returns an error result instead of throwing");
    assert.match(error, /resumee/, "names the subagent");
    assert.match(error, /again|retry/i, "tells the user what to do next");
    assert.doesNotMatch(error, /^Command failed/, "no raw Rex stderr");
    assert.match(result.content[0].text, /resumee/);
  });

  it("keeps pane-gone stderr out of the resume error result", async () => {
    const { agentDir, projectDir, ctx } = freshRoot("worker");
    savedEnv["PI_CODING_AGENT_DIR"] = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const sessionFile = writeSessionFixture(projectDir, "child.jsonl");
    writeSubagentLoadout(sessionFile, {
      agent: "worker",
      toolAllowlist: "piread",
      model: null,
      thinking: null,
      systemPromptMode: null,
      identity: null,
      spawnable: null,
      autoExit: true,
      cwd: projectDir,
      agentDir: null,
    });
    registerName(join(projectDir, "artifacts", "parent-sid"), "resumee2", {
      sessionFile,
      sessionId: "child-sid",
    });

    const fake = fakeRex({ failLaunchFrom: 0, launchError: missingBlock(rexBlock(1), "new") });
    __surfaceTest__.setRexRunner(fake.runner);

    const result = (await __test__.resumeSubagentByName(
      { name: "resumee2", message: "continue" },
      ctx as never,
    )) as { details: { error?: string } };

    const error = result?.details?.error ?? "";
    assert.ok(error, "returns an error result instead of throwing");
    assert.doesNotMatch(error, /no open block/, "no multiplexer noise");
    assert.doesNotMatch(error, /Command failed/, "no raw execFile text");
  });
});

// ── steer delivery: raw multiplexer stderr never reaches the model ──

describe("steer error sanitization", () => {
  afterEach(() => {
    __test__.runningSubagents.clear();
  });

  it("drops raw Rex stderr from the heal-timeout error, keeping pane id and guidance", async () => {
    const running = { id: "steer-1", name: "steer-me", task: "t", surface: rexBlock(5) } as never;
    __test__.runningSubagents.set("steer-1", running);
    const send = () => {
      throw missingBlock(rexBlock(5), "send");
    };

    const result = (await __test__.steerSubagent(running, "hi", send, {
      healWaitMs: 0,
      stepMs: 1,
    })) as { error?: string };

    assert.ok(result.error, "steer reports failure");
    assert.match(result.error, /Failed to deliver message to subagent "steer-me"/, "operation context");
    assert.ok(result.error.includes(rexBlock(5)), "target pane id survives");
    assert.match(result.error, /retry/i, "retry guidance survives");
    assert.match(result.error, /resume/i, "resume guidance survives");
    assert.doesNotMatch(result.error, /Command failed/, "no raw argv dump");
    assert.doesNotMatch(result.error, /no open block/, "no raw stderr");
  });

  it("drops raw Rex stderr from non-healable delivery errors, keeping the Rex subcommand", async () => {
    const running = { id: "steer-2", name: "steer-me", task: "t", surface: rexBlock(6) } as never;
    __test__.runningSubagents.set("steer-2", running);
    const send = () => {
      throw Object.assign(new Error("Command failed: rex send -b block-id -- hi\nopen terminal failed\n"), {
        code: 1,
        stderr: "open terminal failed\n",
      });
    };

    const result = (await __test__.steerSubagent(running, "hi", send, {
      healWaitMs: 0,
      stepMs: 1,
    })) as { error?: string };

    assert.ok(result.error, "steer reports failure");
    assert.match(result.error, /Failed to deliver message to subagent "steer-me"/, "operation context");
    assert.ok(result.error.includes(rexBlock(6)), "target pane id survives");
    assert.match(result.error, /send/, "Rex subcommand context survives");
    assert.doesNotMatch(result.error, /Command failed/, "no raw argv dump");
    assert.doesNotMatch(result.error, /open terminal failed/, "no raw stderr");
  });
});

// ── durable inbox drain: stale dead-parent records must not task-steer ──

describe("inbox drain delivery", () => {
  it("delivers a dead-parent record to an unrelated session context-only (no trigger, no steer)", () => {
    const root = mkdtempSync(join(tmpdir(), "inbox-unrelated-"));
    mkdirSync(join(root, ".git"), { recursive: true });
    const savedInbox = process.env.PI_SUBAGENT_INBOX;
    delete process.env.PI_SUBAGENT_INBOX;
    appendSubagentResult({
      id: "stale-1",
      ts: Date.now(),
      name: "Worker-old",
      task: "old task",
      sessionFile: "/tmp/old.jsonl",
      parentSessionId: "dead-parent",
      repoRoot: root,
      summary: "stale result body",
      exitCode: 0,
      elapsed: 1,
      observedByParent: false,
    });

    const handlers: Record<string, Function> = {};
    const sent: { msg: any; opts: any }[] = [];
    subagentsExtension({
      on: (ev: string, fn: Function) => {
        handlers[ev] = fn;
      },
      registerCommand: () => {},
      registerEntryRenderer() {},
      registerMessageRenderer: () => {},
      registerShortcut: () => {},
      sendUserMessage: () => {},
      sendMessage: (msg: any, opts: any) => {
        sent.push({ msg, opts });
      },
      getAllTools: () => [],
      registerTool: () => {},
      getActiveTools: () => [],
      setActiveTools: () => {},
    } as never);

    try {
      handlers["session_start"]?.(null, {
        cwd: root,
        sessionManager: { getSessionId: () => "fresh-session" },
      });
    } finally {
      if (savedInbox === undefined) delete process.env.PI_SUBAGENT_INBOX;
      else process.env.PI_SUBAGENT_INBOX = savedInbox;
    }

    const inboxSent = sent.filter((s) => s.msg?.details?.fromInbox);
    assert.equal(inboxSent.length, 1, "record surfaced once");
    const { msg, opts } = inboxSent[0];
    assert.equal(msg.customType, "subagent_result");
    assert.equal(msg.details.contextOnly, true, "marked context-only");
    assert.ok(!opts?.triggerTurn, "must not force a turn");
    assert.ok(!opts?.deliverAs, "must not queue as steer/followUp/nextTurn");
    assert.match(msg.content, /Informational/i, "phrased as informational");
  });

  it("still steers an unobserved record into its own resumed parent", () => {
    const root = mkdtempSync(join(tmpdir(), "inbox-own-"));
    mkdirSync(join(root, ".git"), { recursive: true });
    const savedInbox = process.env.PI_SUBAGENT_INBOX;
    delete process.env.PI_SUBAGENT_INBOX;
    appendSubagentResult({
      id: "own-1",
      ts: Date.now(),
      name: "Worker-own",
      task: "my task",
      sessionFile: "/tmp/own.jsonl",
      parentSessionId: "parent-1",
      repoRoot: root,
      summary: "result the parent never saw",
      exitCode: 0,
      elapsed: 1,
      observedByParent: false,
    });

    const handlers: Record<string, Function> = {};
    const sent: { msg: any; opts: any }[] = [];
    subagentsExtension({
      on: (ev: string, fn: Function) => {
        handlers[ev] = fn;
      },
      registerCommand: () => {},
      registerEntryRenderer() {},
      registerMessageRenderer: () => {},
      registerShortcut: () => {},
      sendUserMessage: () => {},
      sendMessage: (msg: any, opts: any) => {
        sent.push({ msg, opts });
      },
      getAllTools: () => [],
      registerTool: () => {},
      getActiveTools: () => [],
      setActiveTools: () => {},
    } as never);

    try {
      handlers["session_start"]?.(null, {
        cwd: root,
        sessionManager: { getSessionId: () => "parent-1" },
      });
    } finally {
      if (savedInbox === undefined) delete process.env.PI_SUBAGENT_INBOX;
      else process.env.PI_SUBAGENT_INBOX = savedInbox;
    }

    const inboxSent = sent.filter((s) => s.msg?.details?.fromInbox);
    assert.equal(inboxSent.length, 1, "record surfaced once");
    const { msg, opts } = inboxSent[0];
    assert.equal(opts?.triggerTurn, true, "parent reclaims via a triggered turn");
    assert.equal(opts?.deliverAs, "steer");
    assert.ok(!msg.details.contextOnly, "not marked context-only");
  });
});

// ── drain read gate: turn_start drains must not re-read an unchanged inbox ──

describe("inbox drain read gate", () => {
  const gateRecord = (root: string, id: string, parentSessionId: string, observed: boolean) => ({
    id,
    ts: Date.now(),
    name: "w",
    task: "t",
    sessionFile: "/tmp/s.jsonl",
    parentSessionId,
    repoRoot: root,
    summary: `body ${id}`,
    exitCode: 0,
    elapsed: 1,
    observedByParent: observed,
  });

  it("skips the inbox read while the stat is unchanged and re-reads after a change", () => {
    const root = mkdtempSync(join(tmpdir(), "inbox-gate-"));
    mkdirSync(join(root, ".git"), { recursive: true });
    const savedInbox = process.env.PI_SUBAGENT_INBOX;
    delete process.env.PI_SUBAGENT_INBOX;
    try {
      appendSubagentResult(gateRecord(root, "gate-1", "other-parent", false));
      const reads = { count: 0 };
      const first = drainSubagentResults(root, "gate-session", { reads });
      assert.deepEqual(first.map((r) => r.id), ["gate-1"], "first drain surfaces the record");
      assert.equal(reads.count, 1, "first drain reads the file");
      const second = drainSubagentResults(root, "gate-session", { reads });
      assert.deepEqual(second, [], "nothing new to surface");
      assert.equal(reads.count, 1, "an unchanged stat skips the read");
      appendSubagentResult(gateRecord(root, "gate-2", "other-parent", false)); // file touch
      const third = drainSubagentResults(root, "gate-session", { reads });
      assert.deepEqual(third.map((r) => r.id), ["gate-2"], "touched record surfaces");
      assert.equal(reads.count, 2, "a changed stat re-reads");
    } finally {
      if (savedInbox === undefined) delete process.env.PI_SUBAGENT_INBOX;
      else process.env.PI_SUBAGENT_INBOX = savedInbox;
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("re-reads when the drain state file is deleted", () => {
    const root = mkdtempSync(join(tmpdir(), "inbox-gate-state-"));
    mkdirSync(join(root, ".git"), { recursive: true });
    const savedInbox = process.env.PI_SUBAGENT_INBOX;
    delete process.env.PI_SUBAGENT_INBOX;
    try {
      appendSubagentResult(gateRecord(root, "a", "elsewhere", true));
      appendSubagentResult(gateRecord(root, "b", "gate-owner", true));
      const reads = { count: 0 };
      const first = drainSubagentResults(root, "gate-owner", { reads });
      assert.deepEqual(first.map((r) => r.id), ["a"], "own record stays unclaimed");
      assert.equal(reads.count, 1);
      drainSubagentResults(root, "gate-owner", { reads });
      assert.equal(reads.count, 1, "unchanged stat skips the read");
      rmSync(join(root, ".pi", "subagent-results.drain.json"), { force: true });
      const third = drainSubagentResults(root, "gate-owner", { reads });
      assert.equal(reads.count, 2, "state deletion re-opens the gate");
      assert.deepEqual(third.map((r) => r.id), ["a"], "records are fresh again once the state is gone");
    } finally {
      if (savedInbox === undefined) delete process.env.PI_SUBAGENT_INBOX;
      else process.env.PI_SUBAGENT_INBOX = savedInbox;
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("treats a missing inbox as a skip and still reads the file once it appears", () => {
    const root = mkdtempSync(join(tmpdir(), "inbox-gate-missing-"));
    mkdirSync(join(root, ".git"), { recursive: true });
    const savedInbox = process.env.PI_SUBAGENT_INBOX;
    delete process.env.PI_SUBAGENT_INBOX;
    try {
      const reads = { count: 0 };
      assert.deepEqual(drainSubagentResults(root, "gate-session", { reads }), []);
      assert.deepEqual(drainSubagentResults(root, "gate-session", { reads }), []);
      assert.equal(reads.count, 0, "a missing inbox never reaches the read");
      appendSubagentResult(gateRecord(root, "late-1", "other-parent", false));
      const surfaced = drainSubagentResults(root, "gate-session", { reads });
      assert.deepEqual(surfaced.map((r) => r.id), ["late-1"], "a once-missing inbox is read when it appears");
      assert.equal(reads.count, 1);
    } finally {
      if (savedInbox === undefined) delete process.env.PI_SUBAGENT_INBOX;
      else process.env.PI_SUBAGENT_INBOX = savedInbox;
      rmSync(root, { recursive: true, force: true });
    }
  });
});
