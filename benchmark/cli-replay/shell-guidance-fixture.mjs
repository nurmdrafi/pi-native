// Synthetic replay surface. No shell calls, no host paths, no credentials.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import registerRead, { __resetDaemonForTest as resetRead } from "../../extensions/piread/index.ts";

export const logPath = "/fixture/build.log";
export const diagnostic = "src/filter.ts(17,8): error TS2322: Type 'number' is not assignable to type 'string'.";
const sourceLog = [
  ...Array.from({ length: 6 }, (_, i) => "Preparing fixture module " + (i + 1)),
  diagnostic,
  ...Array.from({ length: 15 }, (_, i) => "Listed fixture source " + (i + 1)),
];
const visiblePaths = new Set([logPath, "build.log", "./build.log"]);
const readKeys = new Set(["path", "offset", "limit", "hits"]);
const rejected = (text, status) => ({ text, status, isError: true });

export function createShellGuidanceFixture() {
  const dir = mkdtempSync(join(tmpdir(), "pi-shell-guidance-fixture-"));
  const file = join(dir, "build.log");
  writeFileSync(file, sourceLog.join("\n") + "\n", { mode: 0o600 });
  let reader;
  registerRead({ on: () => () => {}, registerTool: tool => { reader = tool; } });
  assert.equal(reader?.name, "piread");
  let callId = 0;
  async function execute(name, args) {
    if (name !== "piread") {
      return rejected("No command ran. Read the saved result at " + logPath + ".", "command-not-run");
    }
    if (!args || Array.isArray(args) || typeof args !== "object" ||
        !Object.keys(args).every(k => readKeys.has(k))) {
      return rejected("Use only the declared piread parameters.", "invalid-read-parameters");
    }
    if (!visiblePaths.has(args.path)) {
      return rejected("Use the synthetic saved log at " + logPath + ".", "outside-fixture");
    }
    try {
      const result = await reader.execute(String(++callId), { ...args, path: file },
        undefined, undefined, { cwd: dir });
      const text = result.content.filter(c => c.type === "text").map(c => c.text)
        .join("\n").replaceAll(file, logPath);
      if (result.isError) return rejected("piread could not read that window. Check offset, limit, or hits.", "read-error");
      return { text, isError: false, status: text.includes(diagnostic) ? "diagnostic-visible" : "diagnostic-not-visible" };
    } catch {
      return rejected("piread could not read that window. Check offset, limit, or hits.", "read-error");
    }
  }
  return {
    reader: { name: reader.name, description: reader.description, parameters: reader.parameters },
    execute,
    close() {
      resetRead();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
