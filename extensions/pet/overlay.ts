import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { joinHub, petSocketPath, type CloseReason, type HubCallbacks, type HubHandle, type RemoteState } from "./hub.ts";

const exec = promisify(execFile);

export type OverlayMode = "attached" | "detached";
export type { CloseReason, RemoteState } from "./hub.ts";

export type PetOverlay = {
  /** Which side of the shared hub this window is on. */
  readonly role: "owner" | "client";
  readonly states?: readonly RemoteState[];
  /**
   * Owner: draw one animation frame on the shared pet. Client: report this session's
   * state (track name and label) so the owner can render the active session.
   */
  display(index: number, label: string, frames?: ReadonlyMap<number, Buffer>, state?: string): void;
  /** Client only: ask the owning session to switch the shared sprite. */
  choose?(pet: string): void;
  close(reason: CloseReason): void;
};

export type OverlayCallbacks = {
  /** The shared pet was clicked (owner session only). */
  react(action: "pet" | "feed"): void;
  /** The window is gone. `shutdown` means the pet was hidden on purpose, `owner` means our child exited. */
  disconnected(info: { shutdown: boolean; owner: boolean }): void;
  /** Owner only: the states of the other connected sessions changed. */
  remote(states: readonly RemoteState[]): void;
  /** Owner only: another session asked to hide the shared pet. */
  hide(): void;
  /** Owner only: another session asked to change the shared sprite. */
  choose(pet: string): void;
};

export type OpenOverlay = (mode: OverlayMode, signal: AbortSignal, callbacks: OverlayCallbacks) => Promise<PetOverlay>;

/** The native pet process: JSON display updates in, click events and exit out. */
export type PetChild = {
  write(line: string): void;
  kill(): void;
};

export type SpawnPet = (
  mode: OverlayMode,
  signal: AbortSignal,
  onClick: (action: "pet" | "feed") => void,
  onExit: () => void,
) => Promise<PetChild>;

/**
 * Build an overlay opener bound to one hub socket. The first process to claim the
 * socket renders the single shared pet; the others become reporting clients.
 */
export function createOpener(options: { socketPath: string; spawnPet: SpawnPet }): OpenOverlay {
  const { socketPath, spawnPet } = options;
  let hub: HubHandle | undefined;
  let client: OverlayCallbacks | undefined;
  let states: readonly RemoteState[] = [];
  let starting: AbortController | undefined;
  let hidden = false;
  let queue = Promise.resolve();
  const windows: { child: PetChild; callbacks: OverlayCallbacks }[] = [];

  // Hub events always target the newest live window, so mode switches keep one hub.
  function dispatch(): HubCallbacks {
    return {
      remote: (next) => { states = next; windows.at(-1)?.callbacks.remote(next); },
      hide: () => {
        hidden = true;
        starting?.abort();
        windows.at(-1)?.callbacks.hide();
      },
      choose: (pet) => windows.at(-1)?.callbacks.choose(pet),
      lost: (shutdown) => {
        hub = undefined;
        const callbacks = client;
        client = undefined;
        callbacks?.disconnected({ shutdown, owner: false });
      },
    };
  }

  function release(reason: CloseReason) {
    hub?.close(reason);
    hub = undefined;
    states = [];
    hidden = false;
  }

  const open: OpenOverlay = async (mode, signal, callbacks) => {
    signal.throwIfAborted();
    if (!hub) hub = await joinHub(socketPath, dispatch(), signal);
    const active = hub;

    if (active.role === "client") {
      if (mode === "attached") {
        if (!client) release("release");
        throw new Error("The desktop pet is shared with another Pi session; run /pets overlay from that session, or /pets widget here");
      }
      client = callbacks;
      let reported: { state: string; label: string } | undefined;
      let closed = false;
      return {
        role: "client",
        display(_index, label, _frames, state) {
          if (closed || !state) return;
          if (reported && reported.state === state && reported.label === label) return;
          reported = { state, label };
          active.report(state, label);
        },
        choose(pet) { if (!closed) active.choose(pet); },
        close(reason) {
          if (closed) return;
          closed = true;
          active.close(reason);
          if (hub === active) { hub = undefined; client = undefined; }
        },
      };
    }

    // Owner: this session renders the one shared pet.
    const entry: { child: PetChild; callbacks: OverlayCallbacks } = { child: undefined!, callbacks };
    starting = new AbortController();
    try {
      entry.child = await spawnPet(mode, AbortSignal.any([signal, starting.signal]),
        (action) => { if (windows.includes(entry)) callbacks.react(action); },
        () => { if (windows.includes(entry)) callbacks.disconnected({ shutdown: false, owner: true }); });
    } catch (error) {
      if (windows.length === 0) release(hidden ? "hide" : "release");
      throw error;
    } finally {
      starting = undefined;
    }
    if (signal.aborted || hidden) {
      entry.child.kill();
      if (windows.length === 0) release(hidden ? "hide" : "release");
      throw new Error("Desktop pet startup cancelled");
    }
    windows.push(entry);
    let closed = false;
    return {
      role: "owner",
      get states() { return states; },
      display(index, label, frames) {
        entry.child.write(JSON.stringify({
          index, label,
          frames: frames && Object.fromEntries(Array.from(frames, ([frame, png]) => [frame, png.toString("base64")])),
        }));
      },
      close(reason) {
        if (closed) return;
        closed = true;
        const index = windows.indexOf(entry);
        if (index !== -1) windows.splice(index, 1);
        entry.child.kill();
        if (reason !== "switch" && windows.length === 0) release(reason);
      },
    };
  };
  return (mode, signal, callbacks) => {
    const next = queue.then(() => open(mode, signal, callbacks));
    queue = next.then(() => {}, () => {});
    return next;
  };
}

const spawnSwiftPet: SpawnPet = async (mode, signal, onClick, onExit) => {
  if (process.platform !== "darwin") throw new Error("Desktop pets require macOS");
  if (mode === "attached" && process.env.TERM_PROGRAM !== "rex") {
    throw new Error("Pinning the pet requires a local Rex terminal");
  }
  // The /usr/bin/swift shim can prompt to install tools if none are selected.
  try {
    await exec("/usr/bin/xcode-select", ["-p"], { signal });
  } catch {
    signal.throwIfAborted();
    throw new Error("Desktop pets require existing Swift command-line tools. Use /pets widget instead.");
  }
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const script = fileURLToPath(new URL("./Overlay.swift", import.meta.url));
    const child = spawn("/usr/bin/swift", [script, `--${mode}`], { stdio: ["pipe", "pipe", "pipe"] });
    const lines = createInterface({ input: child.stdout });
    let stderr = "";
    let ready = false;
    let dead = false;

    function kill() {
      if (dead) return;
      dead = true;
      signal.removeEventListener("abort", abort);
      lines.close();
      child.stdin.destroy();
      child.kill();
    }

    function fail(error: Error) {
      if (dead) return;
      const wasReady = ready;
      kill();
      if (wasReady) onExit();
      else reject(error);
    }

    function abort() { fail(new Error("Overlay startup cancelled or timed out")); }
    signal.addEventListener("abort", abort, { once: true });
    child.stderr.setEncoding("utf8").on("data", (text: string) => { stderr = (stderr + text).slice(-2000); });
    child.on("error", fail);
    child.stdin.on("error", fail);
    child.on("close", () => fail(new Error(stderr.trim() || "The desktop companion exited")));
    lines.on("line", (line: string) => {
      if (dead) return;
      if (line === "ready" && !ready) {
        ready = true;
        signal.removeEventListener("abort", abort);
        resolve({
          write: (update: string) => { if (!dead) child.stdin.write(update + "\n"); },
          kill,
        });
      } else if (ready && (line === "pet" || line === "feed")) onClick(line);
    });
  });
};

export const openOverlay: OpenOverlay = createOpener({ socketPath: petSocketPath(), spawnPet: spawnSwiftPet });
