import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type PetOverlay = {
  display(index: number, label: string, frames?: ReadonlyMap<number, Buffer>): void;
  close(): void;
};

export type OverlayMode = "attached" | "detached";

export type OpenOverlay = (
  mode: OverlayMode,
  signal: AbortSignal,
  react: (action: "pet" | "feed") => void,
  disconnected: () => void,
) => Promise<PetOverlay>;

export const openOverlay: OpenOverlay = async (mode, signal, react, disconnected) => {
  if (process.platform !== "darwin") throw new Error("Desktop pets require macOS");
  if (mode === "attached" && process.env.TERM_PROGRAM !== "rex") {
    throw new Error("Pinning the pet requires a local Rex terminal");
  }
  // The /usr/bin/swift shim can prompt to install tools if none are selected.
  try {
    await exec("/usr/bin/xcode-select", ["-p"], { signal });
  } catch {
    signal.throwIfAborted();
    throw new Error("Desktop pets require existing Swift command-line tools. Use /pet widget instead.");
  }
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const script = fileURLToPath(new URL("./Overlay.swift", import.meta.url));
    const child = spawn("/usr/bin/swift", [script, `--${mode}`], { stdio: ["pipe", "pipe", "pipe"] });
    const lines = createInterface({ input: child.stdout });
    let stderr = "";
    let ready = false;
    let closed = false;

    function close() {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", abort);
      lines.close();
      child.stdin.destroy();
      child.kill();
    }

    function failed(error: Error) {
      if (closed) return;
      close();
      if (ready) disconnected();
      else reject(error);
    }

    function abort() { failed(new Error("Overlay startup cancelled or timed out")); }
    signal.addEventListener("abort", abort, { once: true });
    child.stderr.setEncoding("utf8").on("data", (text: string) => { stderr = (stderr + text).slice(-2000); });
    child.on("error", failed);
    child.stdin.on("error", failed);
    child.on("close", () => failed(new Error(stderr.trim() || "The desktop companion exited")));
    lines.on("line", (line) => {
      if (closed) return;
      if (line === "ready" && !ready) {
        ready = true;
        signal.removeEventListener("abort", abort);
        resolve({
          display(index, label, frames) {
            if (closed) return;
            child.stdin.write(JSON.stringify({
              index, label,
              frames: frames && Object.fromEntries(Array.from(frames, ([index, png]) => [index, png.toString("base64")])),
            }) + "\n");
          },
          close,
        });
      } else if (ready && (line === "pet" || line === "feed")) react(line);
    });
  });
};
