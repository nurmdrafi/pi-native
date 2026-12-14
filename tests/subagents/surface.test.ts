import "./test-env.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  __surfaceTest__, agentsSessionNameFor, closeSurface, createSurfaceRunning,
  isPaneNotFound, listLiveSurfaces, pollForExit, readScreen, sendCommand, sendInterrupt,
} from "../../extensions/subagents/rex.ts";
import { fakeRex, missingBlock, rexBlock, rexOffline, rexSession } from "./rex-fixture.ts";

const anchor = rexBlock(1);
const worker = rexBlock(100);
afterEach(() => __surfaceTest__.setRexRunner(null));

describe("Rex surface", () => {
  it("splits only the verified parent, and targets the created block explicitly", () => {
    const fake = fakeRex();
    __surfaceTest__.setRexRunner(fake.runner, () => anchor);
    assert.equal(createSurfaceRunning("worker", "do-work"), worker);
    assert.deepEqual(fake.calls[0].slice(0, 5), ["split", "-s", anchor, "-b", anchor]);
    assert.equal(fake.calls[0].at(-1), "do-work");
    assert.ok(fake.calls[0].includes("--focus=false"));
    sendCommand(worker, "--literal 'text'; $value");
    assert.deepEqual(fake.calls[1], ["send", "-s", worker, "-b", worker, "--autostart=false", "--", "--literal 'text'; $value"]);
    assert.deepEqual(fake.calls[2], ["send-key", "-s", worker, "-b", worker, "--autostart=false", "enter"]);
    sendInterrupt(worker);
    assert.deepEqual(fake.calls[3], ["send-key", "-s", worker, "-b", worker, "--autostart=false", "ctrl+c"]);
    readScreen(worker);
    assert.deepEqual(fake.calls[4], ["capture", "-s", worker, "-b", worker, "--autostart=false", "--trim", "--unwrap"]);
    closeSurface(worker);
    assert.deepEqual(fake.calls[5], ["block", "close", "-s", worker, "--autostart=false", worker]);
    assert.equal(fake.calls.length, 6, "never close the parent's session");
  });

  it("recovers a definitively missing parent once with an atomic detached launch", () => {
    const fake = fakeRex();
    __surfaceTest__.setRexRunner((args) => {
      if (args[0] === "split") throw missingBlock(anchor, "split");
      return fake.runner(args);
    }, () => anchor);
    const project = agentsSessionNameFor("/work/project");
    assert.equal(createSurfaceRunning("worker", "do-work", project), worker);
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.calls[0][1], `${project}-worker`);
    assert.ok(fake.calls[0].includes("--keep-open"));
    assert.notEqual(project, agentsSessionNameFor("/elsewhere/project"));
  });

  it("never duplicates an ambiguously failed split", () => {
    const fake = fakeRex({ failLaunchFrom: 0 });
    __surfaceTest__.setRexRunner(fake.runner, () => anchor);
    assert.throws(() => createSurfaceRunning("worker", "do-work"), /could not connect/);
    assert.deepEqual(fake.calls.map((args) => args[0]), ["split"]);
  });

  it("cleans up only its own detached block and empty session", () => {
    const fake = fakeRex();
    __surfaceTest__.setRexRunner((args) => args[1] === "ls" && args.includes(rexSession(101))
      ? '{"blocks":[{"block_id":"a user pane"}]}' : fake.runner(args));
    const empty = createSurfaceRunning("empty", "true");
    const populated = createSurfaceRunning("populated", "true");
    closeSurface(empty);
    closeSurface(populated);
    assert.deepEqual(fake.of("kill"), [["kill", "--autostart=false", rexSession(100)]]);
  });
});

describe("Rex liveness and completion", () => {
  it("recognizes only scoped block absence, not generic lookup or server failures", async () => {
    assert.equal(isPaneNotFound(missingBlock(worker)), true);
    assert.equal(isPaneNotFound(rexOffline()), false);
    assert.equal(isPaneNotFound(new Error(`Error: block target "${worker}" not found`)), false);
    __surfaceTest__.setRexRunner(() => { throw rexOffline(); });
    assert.equal(await listLiveSurfaces([worker]), null);
    __surfaceTest__.setRexRunner(() => "{}");
    assert.equal(await listLiveSurfaces([worker]), null);
    __surfaceTest__.setRexRunner((args) => {
      if (args.includes(worker)) throw missingBlock(worker);
      return '{"last_exit":null}';
    });
    assert.deepEqual(await listLiveSurfaces([worker, anchor]), new Set([anchor]));
  });

  it("does not mark an outage gone; accepts a recovered Rex process exit", async () => {
    let checks = 0;
    __surfaceTest__.setRexRunner(() => {
      if (++checks < 4) throw rexOffline();
      return '{"last_exit":{"exit_code":127}}';
    });
    const result = await pollForExit(worker, new AbortController().signal, { interval: 1 });
    assert.equal(checks, 4);
    assert.equal(result.reason, "gone");
    assert.equal(result.exitCode, 127);
  });

  it("detects confirmed absence and cancels a poll during an outage", async () => {
    __surfaceTest__.setRexRunner(() => { throw missingBlock(worker); });
    assert.deepEqual(await pollForExit(worker, new AbortController().signal, { interval: 1 }), { reason: "gone", exitCode: -1 });
    __surfaceTest__.setRexRunner(() => { throw rexOffline(); });
    const controller = new AbortController();
    await assert.rejects(pollForExit(worker, controller.signal, { interval: 50_000, onTick: () => controller.abort() }), /abort/i);
  });

  it("prefers the Pi exit sidecar or Claude stop sentinel even during an outage", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pi-rex-poll-"));
    try {
      const sessionFile = join(dir, "child.jsonl");
      const sentinelFile = join(dir, "claude-stop");
      const statusFile = join(dir, "launch.status");
      writeFileSync(statusFile, "23\n");
      writeFileSync(sentinelFile, "Claude summary");
      writeFileSync(`${sessionFile}.exit`, '{"type":"error","errorMessage":"provider overloaded"}');
      __surfaceTest__.setRexRunner(() => { throw rexOffline(); });
      const poll = () => pollForExit(worker, new AbortController().signal, { interval: 1, sessionFile, sentinelFile, statusFile });
      assert.deepEqual(await poll(), { reason: "error", exitCode: 1, errorMessage: "provider overloaded" });
      assert.deepEqual(await poll(), { reason: "sentinel", exitCode: 0 });
      rmSync(sentinelFile);
      assert.deepEqual(await poll(), { reason: "sentinel", exitCode: 23 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
