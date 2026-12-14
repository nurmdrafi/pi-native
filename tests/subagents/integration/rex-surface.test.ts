import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  agentsSessionNameFor, closeSurface, createSurfaceRunning, isRexAvailable, listLiveSurfaces,
  ownedSessionFor, pollForExit, sendCommand, sendInterrupt, shellEscape,
} from "../../../extensions/subagents/rex.ts";
import { createTestEnv, cleanupTestEnv, createTrackedSurface, listPanes, waitForScreen } from "./harness.ts";

const live = process.env.PI_TEST_REX === "1" && isRexAvailable();

test("Rex detached launch, delivery, capture, interrupt, status and cleanup", { skip: !live, timeout: 25_000 }, async () => {
  const env = createTestEnv();
  const saved = process.env.REX_BLOCK;
  delete process.env.REX_BLOCK; // Do not target the runner's pane, even when launched inside Rex.
  try {
    const worker = createSurfaceRunning("smoke", "echo READY; read -r text; echo got:$text; exec /bin/sleep 100", agentsSessionNameFor(env.dir));
    env.surfaces.push(worker);
    assert.ok(ownedSessionFor(worker));
    await waitForScreen(worker, /^READY$/m, 5_000);
    sendCommand(worker, "hello from Rex");
    await waitForScreen(worker, /^got:hello from Rex$/m, 5_000);
    sendInterrupt(worker);
    const stopped = await pollForExit(worker, AbortSignal.timeout(5_000), { interval: 50 });
    assert.equal(stopped.reason, "gone");
    assert.notEqual(stopped.exitCode, 0);

    const crashed = createSurfaceRunning("exit-23", "exit 23", agentsSessionNameFor(env.dir));
    env.surfaces.push(crashed);
    assert.deepEqual(await pollForExit(crashed, AbortSignal.timeout(5_000), { interval: 50 }),
      { reason: "gone", exitCode: 23, errorMessage: undefined });
    closeSurface(worker);
    assert.deepEqual(await listLiveSurfaces([worker, crashed]), new Set([crashed]));
  } finally {
    if (saved === undefined) delete process.env.REX_BLOCK;
    else process.env.REX_BLOCK = saved;
    cleanupTestEnv(env);
  }
});

test("Rex only splits the actual parent terminal", { skip: !live, timeout: 25_000 }, async () => {
  const env = createTestEnv();
  try {
    const root = createTrackedSurface(env, "actual-parent");
    const code = (expected: string) => `import {createSurfaceRunning,ownedSessionFor} from ${JSON.stringify(new URL("../../../extensions/subagents/rex.ts", import.meta.url).href)}; const block = createSurfaceRunning("nested", "echo SPLIT; exec /bin/sleep 100"); console.log(${JSON.stringify(expected)} + block + "_" + (ownedSessionFor(block) ?? "shared"));`;
    sendCommand(root, `${shellEscape(process.execPath)} --input-type=module -e ${shellEscape(code("__CREATED_"))}`);
    const screen = await waitForScreen(root, /^__CREATED_block:[\da-f-]+_shared$/m, 8_000);
    const [, block] = screen.match(/^__CREATED_(block:[\da-f-]+)_shared$/m)!;
    env.surfaces.unshift(block);
    assert.deepEqual(new Set(listPanes(root)), new Set([root, block]));
    await waitForScreen(block, /^SPLIT$/m, 5_000);

    // From outside that terminal, merely inheriting its ID must not authorize a split.
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", code("__UNVERIFIED_")], {
      encoding: "utf8", env: { ...process.env, REX_BLOCK: root },
    });
    const match = output.match(/^__UNVERIFIED_(block:[\da-f-]+)_(session:[\da-f-]+)$/m);
    assert.ok(match, output);
    const [, detached, session] = match;
    // The launching process exited, so recover its owned session ID explicitly.
    const { rememberOwnedSession } = await import("../../../extensions/subagents/rex.ts");
    rememberOwnedSession(detached, session);
    env.surfaces.unshift(detached);
    assert.deepEqual(new Set(listPanes(root)), new Set([root, block]));
  } finally {
    cleanupTestEnv(env);
  }
});
