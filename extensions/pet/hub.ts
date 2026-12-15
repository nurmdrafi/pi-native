import { createInterface } from "node:readline";
import { lstat, mkdir, rmdir, unlink } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export type CloseReason = "hide" | "release" | "switch";
export type RemoteState = { state: string; label: string; at: number };
export type HubCallbacks = {
  remote(states: readonly RemoteState[]): void;
  hide(): void;
  choose(pet: string): void;
  lost(shutdown: boolean): void;
};
export type HubHandle = {
  readonly role: "owner" | "client";
  report(state: string, label: string): void;
  choose(pet: string): void;
  close(reason: CloseReason): void;
};

export function petSocketPath() {
  return path.join(os.tmpdir(), `pi-pet-${process.getuid?.() ?? 0}`, "pet.sock");
}

const code = (error: unknown) => (error as NodeJS.ErrnoException).code;

function listen(socketPath: string): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(socketPath, () => { server.off("error", reject); resolve(server); });
  });
}

function connect(socketPath: string): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath);
    socket.once("error", reject);
    socket.once("connect", () => { socket.off("error", reject); resolve(socket); });
  });
}

// Only one contender may reap a stale socket. Normal shutdown leaves cleanup to Node.
async function reap(socketPath: string) {
  const lock = `${socketPath}.reap`;
  try { await mkdir(lock, { mode: 0o700 }); } catch (error) {
    if (code(error) === "EEXIST") return;
    throw error;
  }
  try {
    const before = await lstat(socketPath).catch(() => undefined);
    if (!before?.isSocket()) return;
    try { (await connect(socketPath)).destroy(); return; } catch (error) {
      if (code(error) !== "ECONNREFUSED") return;
    }
    const after = await lstat(socketPath).catch(() => undefined);
    if (after?.ino === before.ino && after.dev === before.dev) await unlink(socketPath);
  } finally {
    await rmdir(lock);
  }
}

export async function joinHub(socketPath: string, callbacks: HubCallbacks, signal: AbortSignal): Promise<HubHandle> {
  const dir = path.dirname(socketPath);
  await mkdir(dir, { mode: 0o700, recursive: true });
  const info = await lstat(dir);
  if (!info.isDirectory() || info.uid !== process.getuid?.() || (info.mode & 0o077)) {
    throw new Error("The shared pet socket needs a private directory");
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    signal.throwIfAborted();
    try { return ownerHandle(await listen(socketPath), callbacks); } catch (error) {
      // A concurrent Unix-socket bind can also lose with EEXIST on macOS.
      if (code(error) !== "EADDRINUSE" && code(error) !== "EEXIST") throw error;
    }
    try { return clientHandle(await connect(socketPath), callbacks); } catch (error) {
      if (code(error) === "ECONNREFUSED") await reap(socketPath);
      else if (code(error) !== "ENOENT") throw error;
    }
    await delay(25, undefined, { signal });
  }
  throw new Error("Could not open the shared pet socket");
}

function ownerHandle(server: net.Server, callbacks: HubCallbacks): HubHandle {
  server.unref();
  const clients = new Map<net.Socket, RemoteState | undefined>();
  let closed = false;
  const publish = () => callbacks.remote([...clients.values()].filter((state) => state !== undefined));
  server.on("connection", (socket) => {
    if (closed) { socket.destroy(); return; }
    socket.unref();
    clients.set(socket, undefined);
    const lines = createInterface({ input: socket });
    lines.on("line", (line) => {
      if (closed) return;
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message?.type === "state" && typeof message.state === "string" && typeof message.label === "string") {
        clients.set(socket, { state: message.state, label: message.label, at: Date.now() });
        publish();
      } else if (message?.type === "hide") callbacks.hide();
      else if (message?.type === "choose" && typeof message.pet === "string") callbacks.choose(message.pet);
    });
    lines.on("error", () => socket.destroy());
    socket.on("close", () => {
      lines.close();
      const hadState = clients.get(socket) !== undefined;
      clients.delete(socket);
      if (!closed && hadState) publish();
    });
  });
  return {
    role: "owner", report() {}, choose() {},
    close(reason) {
      if (closed || reason === "switch") return;
      closed = true;
      server.close();
      for (const socket of clients.keys()) {
        if (reason === "hide") socket.end('{"type":"shutdown"}\n', () => socket.destroy());
        else socket.destroy();
      }
      clients.clear();
    },
  };
}

function clientHandle(socket: net.Socket, callbacks: HubCallbacks): HubHandle {
  socket.unref();
  const lines = createInterface({ input: socket });
  let shutdown = false;
  let closed = false;
  lines.on("line", (line) => { if (line === '{"type":"shutdown"}') shutdown = true; });
  lines.on("error", () => socket.destroy());
  socket.on("close", () => { lines.close(); if (!closed) callbacks.lost(shutdown); });
  function send(message: Record<string, string>) {
    if (!closed && socket.writable) socket.write(`${JSON.stringify(message)}\n`);
  }
  return {
    role: "client",
    report(state, label) { send({ type: "state", state, label }); },
    choose(pet) { send({ type: "choose", pet }); },
    close(reason) {
      if (closed) return;
      closed = true;
      if (reason === "hide") socket.end('{"type":"hide"}\n');
      else socket.destroy();
    },
  };
}
