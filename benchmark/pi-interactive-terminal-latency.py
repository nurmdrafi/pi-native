#!/usr/bin/env python3
"""Time the real Pi terminal with a scripted offline provider (macOS)."""
import argparse
import errno
import fcntl
import json
import math
import os
from pathlib import Path
import pty
import select
import shutil
import statistics
import struct
import subprocess
import sys
import tempfile
import termios
import time

ROOT = Path(__file__).resolve().parents[1]
NO_NETWORK = '(version 1)(allow default)(deny network*)'
PROVIDER = """
import { createAssistantMessageEventStream } from "__PI_AI__";
export default function (pi) {
  pi.on("session_start", (_event, ctx) => ctx.ui.notify("TERMINAL_SESSION_READY", "info"));
  pi.on("agent_settled", (_event, ctx) => ctx.ui.notify("TERMINAL_SETTLED", "info"));
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  pi.registerProvider("tui-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline", api: "tui-fixture",
    models: [{ id: "tui-fixture-local", name: "TUI fixture", input: ["text"],
      contextWindow: 32000, maxTokens: 100, reasoning: false, cost }],
    streamSimple(model, { messages }) {
      const result = messages.findLast(message => message.role === "toolResult");
      const done = Boolean(result);
      const valid = done && (result.content[0]?.text ?? "").includes("TERMINAL_LAST_LINE");
      const content = done ? { type: "text", text: valid ? "TERMINAL_PASS" : "TERMINAL_FAIL" }
        : { type: "toolCall", id: "fixture-command", name: process.env.PI_TUI_FIXTURE_TOOL,
            arguments: { command: "sh ./fixture.sh" } };
      const reason = done ? "stop" : "toolUse";
      const message = { role: "assistant", content: [content], stopReason: reason, provider: model.provider,
        api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      if (done) {
        stream.push({ type: "text_start", contentIndex: 0, partial: message });
        stream.push({ type: "text_end", contentIndex: 0, content: content.text, partial: message });
      } else {
        stream.push({ type: "toolcall_start", contentIndex: 0, partial: message });
        stream.push({ type: "toolcall_end", contentIndex: 0, toolCall: content, partial: message });
      }
      stream.push({ type: "done", reason, message });
      stream.end();
      return stream;
    },
  });
}
"""
EDIT_PROBE = b"Check interactive terminal latency"

def millis(seconds):
    return round(seconds * 1000, 2)


class Terminal:
    def __init__(self, fd):
        self.fd = fd
        self.output = b""
        self.last_at = 0.0

    def wait(self, marker, timeout=8):
        if marker in self.output:
            return self.last_at
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if not select.select([self.fd], [], [], min(0.1, max(0, deadline - time.monotonic())))[0]:
                continue
            try:
                block = os.read(self.fd, 65536)
            except OSError as error:
                if error.errno != errno.EIO:
                    raise
                break
            if not block:
                break
            self.last_at = time.monotonic()
            self.output = (self.output + block)[-262144:]
            if marker in self.output:
                return self.last_at
        raise RuntimeError(f"Terminal did not show {marker!r}: {self.output[-1400:]!r}")


def run_trial(root, node, cli, provider, arm, width, launcher=None):
    with tempfile.TemporaryDirectory(prefix=f"{arm}-", dir=root) as temp:
        workspace = Path(temp)
        agent = workspace / "agent"
        agent.mkdir()
        cache = root / "cache"
        cache.mkdir(exist_ok=True)
        tool = "superbash" if arm == "native" else "bash"
        (workspace / "fixture.sh").write_text(
            "printf 'TERMINAL_FIRST_LINE\\n'; sleep 0.20; printf 'TERMINAL_LAST_LINE\\n'\n"
        )
        flags = ["--no-extensions", "--no-skills", "--no-prompt-templates", "--no-context-files"]
        if arm == "native":
            settings = json.loads((ROOT / "settings.json").read_text())
            settings["packages"] = []
            for name in ("extensions", "skills", "prompts", "AGENTS.md"):
                (agent / name).symlink_to(ROOT / name)
            (agent / "settings.json").write_text(json.dumps(settings))
            flags = []
        env = {"PATH": f"{Path(node).parent}:{ROOT / 'bin'}:/opt/homebrew/bin:/usr/bin:/bin",
               "HOME": str(workspace), "TMPDIR": str(cache), "TERM": "xterm-256color",
               "PI_CODING_AGENT_DIR": str(agent), "PI_OFFLINE": "1", "PI_TUI_FIXTURE_TOOL": tool,
               "SUPERBASH_BIN": str(ROOT / "bin/superbash")}
        master, slave = pty.openpty()
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 42, width, 0, 0))
        terminal = Terminal(master)
        started = time.monotonic()
        process = subprocess.Popen(
            ["/usr/bin/sandbox-exec", "-p", NO_NETWORK, *([str(launcher)] if launcher else [node, cli]), "--offline", "--no-session",
             "--tools", tool, "--model", "tui-fixture/tui-fixture-local", "-e", str(provider), *flags],
            stdin=slave, stdout=slave, stderr=slave, env=env, cwd=workspace,
        )
        os.close(slave)
        try:
            drawn = terminal.wait(b"tui-fixture-local")
            terminal.wait(b"TERMINAL_SESSION_READY")
            terminal.output = b""
            os.write(master, EDIT_PROBE)
            ready = terminal.wait(EDIT_PROBE)
            sent = time.monotonic()
            os.write(master, b"\r")
            visible = terminal.wait(b"TERMINAL_FIRST_LINE")
            terminal.wait(b"TERMINAL_PASS")
            if b"TERMINAL_LAST_LINE" not in terminal.output:
                raise AssertionError("final command output did not reach the terminal")
            completed = time.monotonic()
            terminal.wait(b"TERMINAL_SETTLED")
            # Drain the PTY as Pi exits so output backpressure cannot delay shutdown.
            os.write(master, b"/quit\r")
            exit_deadline = time.monotonic() + 2
            while process.poll() is None and time.monotonic() < exit_deadline:
                if select.select([master], [], [], 0.05)[0]:
                    try:
                        os.read(master, 65536)
                    except OSError as error:
                        if error.errno != errno.EIO:
                            raise
                        break
            if process.poll() is not None and process.returncode:
                raise RuntimeError(f"Pi exited with status {process.returncode}")
            return {"launch_to_first_frame_ms": millis(drawn - started),
                    "launch_to_usable_prompt_ms": millis(ready - started),
                    "enter_to_first_output_ms": millis(visible - sent),
                    "enter_to_verified_completion_ms": millis(completed - sent)}
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=3)
            os.close(master)


def summary(samples):
    return {key: {"median": round(statistics.median(row[key] for row in samples), 2),
                  "p95": sorted(row[key] for row in samples)[math.ceil(.95 * len(samples)) - 1]}
            for key in samples[0]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trials", type=int, default=15, choices=range(1, 41), metavar="1–40")
    parser.add_argument("--width", type=int, default=120, choices=range(60, 201), metavar="60–200")
    parser.add_argument("--launcher", type=Path, help="Use a launcher such as bin/pi with the same isolated profiles")
    options = parser.parse_args()
    if sys.platform != "darwin":
        parser.error("requires macOS sandbox-exec and a pseudo-terminal")
    found = shutil.which("node")
    if not found:
        parser.error("Node must be on PATH")
    node = str(Path(found).resolve(strict=True))
    cli = str((ROOT / "node_modules/.bin/pi").resolve(strict=True))
    uri = (ROOT / "node_modules/@earendil-works/pi-ai/dist/index.js").resolve(strict=True).as_uri()
    arms = ("stock", "native")
    rows = {arm: [] for arm in arms}
    with tempfile.TemporaryDirectory(prefix="pi-tui-latency-", dir="/private/tmp") as temp:
        root = Path(temp)
        provider = root / "provider.mjs"
        provider.write_text(PROVIDER.replace("__PI_AI__", uri))
        for trial in range(-2, options.trials):
            for arm in (arms if trial % 2 == 0 else arms[::-1]):
                row = run_trial(root, node, cli, provider, arm, options.width,
                                options.launcher.resolve(strict=True) if options.launcher else None)
                if trial >= 0:
                    rows[arm].append(row)
    print(json.dumps({"width": options.width, "trials_per_arm": options.trials,
                      "launcher": str(options.launcher.resolve()) if options.launcher else cli,
                      "node": subprocess.check_output([node, "--version"], text=True).strip(),
                      "pi": json.loads((ROOT / "node_modules/@earendil-works/pi-coding-agent/package.json").read_text())["version"],
                      "macos": subprocess.check_output(["/usr/bin/sw_vers", "-productVersion"], text=True).strip(),
                      "summary": {arm: summary(rows[arm]) for arm in arms}, "samples": rows}, indent=2))


if __name__ == "__main__":
    main()
