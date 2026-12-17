// Scrub inherited child-identity env and redirect the durable inbox BEFORE any
// extension import loads — every invocation style must get the same isolation.
import "./test-env.ts";
import { fakeRex, rexBlock } from "./rex-fixture.ts";
import { execFileSync } from "node:child_process";

import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { __surfaceTest__ } from "../../extensions/subagents/rex.ts";

delete process.env.PI_SUBAGENT_ALLOWED;
delete process.env.PI_SUBAGENT_AGENT;
const subagentsModule = await import("../../extensions/subagents/runtime.ts");
const { __test__ } = subagentsModule;
const { pollForExit } = await import("../../extensions/subagents/rex.ts");

function freshRoot(agentName?: string): { agentDir: string; projectDir: string; ctx: unknown } {
  const root = mkdtempSync(join(tmpdir(), "atomic-launch-"));
  const agentDir = join(root, "agent-home");
  const projectDir = join(root, "project");
  mkdirSync(projectDir, { recursive: true });
  if (agentName) {
    const agentsDir = join(agentDir, "agents");
    mkdirSync(agentsDir, { recursive: true });
    writeFileSync(
      join(agentsDir, `${agentName}.md`),
      `---\nname: ${agentName}\ntools: piread\n---\n\nBody.\n`,
      "utf8",
    );
  }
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
  }
  delete process.env.PI_SUBAGENT_ALLOWED;
  delete process.env.PI_SUBAGENT_AGENT;
});

afterEach(() => {
  __surfaceTest__.setRexRunner(null);
  __test__.runningSubagents.clear();
  mock.timers.reset();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

// ── fix 1: atomic launch ──

describe("atomic pane launch", () => {
  it("starts the launch script in one Rex command", async () => {
    const { agentDir, ctx } = freshRoot("worker");
    savedEnv.PI_CODING_AGENT_DIR = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const fake = fakeRex();
    __surfaceTest__.setRexRunner(fake.runner);

    const running = await __test__.launchSubagent(
      { agent: "worker", task: "atomic launch", name: "racer" } as never,
      ctx as never,
    );

    assert.equal(running.surface, rexBlock(100));
    assert.equal(fake.calls.length, 1, "no shell setup or second delivery command");
    const [args] = fake.of("new");
    assert.ok(args.includes("--shell=none"));
    assert.deepEqual(args.slice(-4, -1), ["--", "/bin/bash", "-c"]);
    assert.ok(args.at(-1)?.includes(`bash '${running.launchScriptFile}'`));

    // Exercise the real launcher without invoking Pi or a model. Its status
    // comes from the script, not the CLI or text printed to the screen.
    writeFileSync(running.launchScriptFile!, "exit 23\n");
    assert.throws(() => execFileSync("/bin/bash", ["-c", args.at(-1)!]), { status: 23 });
    assert.deepEqual(await pollForExit(running.surface, new AbortController().signal, {
      interval: 1, statusFile: `${running.launchScriptFile}.status`,
    }), { reason: "sentinel", exitCode: 23 });
  });

  it("records monotonic spawn-stage offsets for the latency export", async () => {
    const { agentDir, ctx } = freshRoot("worker");
    savedEnv.PI_CODING_AGENT_DIR = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const fake = fakeRex();
    __surfaceTest__.setRexRunner(fake.runner);

    const running = await __test__.launchSubagent(
      { agent: "worker", task: "stage stamps", name: "timed" } as never,
      ctx as never,
    );

    const stages = running.spawnStages as Record<string, number>;
    assert.ok(stages, "the launch records its stages");
    const keys = ["config", "session", "loadout", "env", "prompts", "pane"];
    assert.deepEqual(Object.keys(stages), keys, "every launch step is stamped");
    for (const k of keys) assert.ok(Number.isFinite(stages[k]) && stages[k] >= 0, `${k} offset`);
    for (let i = 1; i < keys.length; i++)
      assert.ok(
        stages[keys[i]] >= stages[keys[i - 1]],
        `${keys[i]} cannot precede ${keys[i - 1]}`,
      );
  });

  it("launches without waiting on a timer", async () => {
    const { agentDir, ctx } = freshRoot("worker");
    savedEnv.PI_CODING_AGENT_DIR = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = agentDir;

    const fake = fakeRex();
    __surfaceTest__.setRexRunner(fake.runner);

    mock.timers.enable({ apis: ["setTimeout"] });

    let settled = false;
    const launched = __test__
      .launchSubagent({ agent: "worker", task: "no sleep", name: "swift" } as never, ctx as never)
      .then((r: unknown) => {
        settled = true;
        return r;
      })
      .catch((e: unknown) => {
        settled = true;
        throw e;
      });

    // Drain microtasks + real macrotasks. A launch that parks on the mocked
    // shell-ready setTimeout cannot settle here; one with no timer does.
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(settled, "launch resolves without waiting on the shell-ready delay");
    mock.timers.reset();
    await launched;
  });

});

describe("clean-exit sidecar", () => {
  it("child writes a done .exit sidecar on clean agent_end auto-exit", async () => {
    const root = mkdtempSync(join(tmpdir(), "done-sidecar-"));
    const sessionFile = join(root, "child.jsonl");
    writeFileSync(
      sessionFile,
      [
        JSON.stringify({ type: "session", id: "child-sid", cwd: root }),
        JSON.stringify({
          type: "message",
          message: { role: "assistant", content: [{ type: "text", text: "Done." }] },
        }),
      ].join("\n") + "\n",
      "utf8",
    );

    savedEnv.PI_SUBAGENT_SESSION = process.env.PI_SUBAGENT_SESSION;
    savedEnv.PI_SUBAGENT_AUTO_EXIT = process.env.PI_SUBAGENT_AUTO_EXIT;
    savedEnv.PI_SUBAGENT_TASK = process.env.PI_SUBAGENT_TASK;
    savedEnv.PI_SUBAGENT_ID = process.env.PI_SUBAGENT_ID;
    savedEnv.PI_SUBAGENT_ACTIVITY_FILE = process.env.PI_SUBAGENT_ACTIVITY_FILE;
    process.env.PI_SUBAGENT_SESSION = sessionFile;
    process.env.PI_SUBAGENT_AUTO_EXIT = "1";
    process.env.PI_SUBAGENT_TASK = "sidecar test";
    process.env.PI_SUBAGENT_ID = "test1234";
    process.env.PI_SUBAGENT_ACTIVITY_FILE = join(root, "activity.json");
    // Keep this child's durable self-report out of the real repo inbox.
    savedEnv.PI_SUBAGENT_INBOX = process.env.PI_SUBAGENT_INBOX;
    process.env.PI_SUBAGENT_INBOX = join(root, "subagent-inbox.jsonl");

    const handlers: Record<string, Function[]> = {};
    const fakePi = {
      on: (event: string, fn: Function) => {
        handlers[event] = handlers[event] ?? [];
        handlers[event].push(fn);
      },
      registerShortcut: () => {},
      registerCommand: () => {},
      registerTool: () => {},
    };
    const subagentDone = (await import("../../extensions/subagents/subagent-done.ts")).default;
    subagentDone(fakePi as never);

    const fired = { shutdown: false };
    handlers["agent_end"][0](
      { messages: [{}, {}] },
      { shutdown: () => (fired.shutdown = true) },
    );

    assert.ok(fired.shutdown, "auto-exit still shuts the child down");
    const exitPath = `${sessionFile}.exit`;
    assert.ok(existsSync(exitPath), "clean exit writes the .exit sidecar");
    const payload = JSON.parse(readFileSync(exitPath, "utf8"));
    assert.equal(payload.type, "done");
    assert.equal(payload.exitCode, 0);
  });
});
