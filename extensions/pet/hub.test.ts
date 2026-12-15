import assert from "node:assert/strict";
import { mkdtemp, rmdir } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createOpener, type OverlayCallbacks, type PetOverlay } from "./overlay.ts";
import { joinHub, type HubCallbacks } from "./hub.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

const callbacks = (overrides: Partial<OverlayCallbacks> = {}): OverlayCallbacks => ({
  react() {}, disconnected() {}, remote() {}, hide() {}, choose() {}, ...overrides,
});

test("simultaneous sessions share one pet, report work, take over, and hide globally", { timeout: 5000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "pi-pet-test-"));
  const socketPath = path.join(dir, "pet.sock");
  const signal = new AbortController().signal;
  const handles: PetOverlay[] = [];
  let spawned = 0;
  let live = 0;
  const makeOpener = () => createOpener({ socketPath, spawnPet: async () => {
    spawned++;
    live++;
    return { write() {}, kill() { live--; } };
  } });
  const open = async (opener: ReturnType<typeof makeOpener>, cb: OverlayCallbacks) => {
    const handle = await opener("detached", signal, cb);
    handles.push(handle);
    return handle;
  };
  const a = makeOpener(), b = makeOpener();
  const report = deferred<string>();
  const lost = deferred<boolean>();
  const cb = callbacks({
    remote(states) { if (states.length) report.resolve(states[0].label); },
    disconnected(info) { lost.resolve(info.shutdown); },
  });
  try {
    const both = await Promise.all([open(a, cb), open(b, cb)]);
    const ownerIndex = both.findIndex((pet) => pet.role === "owner");
    assert.notEqual(ownerIndex, -1);
    const owner = both[ownerIndex], client = both[1 - ownerIndex];
    const survivor = ownerIndex === 0 ? b : a;
    assert.equal(client.role, "client");
    assert.equal(spawned, 1);
    client.display(0, "Using tools", undefined, "running");
    assert.equal(await report.promise, "Using tools");
    await assert.rejects(survivor("attached", signal, cb), /shared with another Pi session/);
    owner.close("release");
    assert.equal(await lost.promise, false);
    const chose = deferred<string>();
    const adopted = await open(survivor, callbacks({
      hide() { adopted.close("hide"); },
      choose(name) { chose.resolve(name); },
    }));
    assert.equal(adopted.role, "owner");
    assert.equal(live, 1);
    const hidden = deferred<boolean>();
    const observer = await open(makeOpener(), callbacks({ disconnected(info) { hidden.resolve(info.shutdown); } }));
    const requester = await open(makeOpener(), callbacks());
    observer.choose?.("Dewey");
    assert.equal(await chose.promise, "Dewey");
    requester.close("hide");
    assert.equal(await hidden.promise, true);
    assert.equal(live, 0);
  } finally {
    for (const handle of handles) handle.close("release");
    await rmdir(dir);
  }
});

test("a concurrent bind reporting EEXIST still joins the live owner", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "pi-pet-test-"));
  const socketPath = path.join(dir, "pet.sock");
  const signal = AbortSignal.timeout(3000);
  const callbacks: HubCallbacks = { remote() {}, hide() {}, choose() {}, lost() {} };
  const owner = await joinHub(socketPath, callbacks, signal);
  try {
    const listen = t.mock.method(net.Server.prototype, "listen", function (this: net.Server) {
      process.nextTick(() => this.emit("error", Object.assign(new Error("Bind race"), { code: "EEXIST" })));
      return this;
    }, { times: 1 });
    const client = await joinHub(socketPath, callbacks, signal);
    try {
      assert.equal(listen.mock.callCount(), 1);
      assert.equal(client.role, "client");
    } finally {
      client.close("release");
    }
  } finally {
    owner.close("release");
    await rmdir(dir);
  }
});
