/** The real Rex subprocess boundary captures stderr, even when the CLI fails. */
import "./test-env.ts";

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

describe("rex child stderr capture", () => {
  it("a failed Rex command prints nothing to the parent terminal", () => {
    const dir = mkdtempSync(join(tmpdir(), "pi-rex-stderr-"));
    try {
      const fakeRex = join(dir, "rex");
      writeFileSync(
        fakeRex,
        "#!/bin/sh\n" +
          "echo 'Error: could not connect to Rex server' >&2\n" +
          "exit 1\n",
        { mode: 0o755 },
      );
      const probe =
        `import { sendInterrupt } from ${JSON.stringify(
          pathToFileURL(join(import.meta.dirname, "../../extensions/subagents/rex.ts")).href,
        )};\n` + `try { sendInterrupt("block:00000000-0000-4000-8000-000000000001"); } catch (err) {
          if (!String(err.stderr).includes("could not connect")) throw err;
        }\n`;
      const child = spawnSync(process.execPath, ["--input-type=module", "-e", probe], {
        encoding: "utf8",
        env: { ...process.env, PATH: `${dir}:${process.env.PATH ?? ""}` },
      });
      assert.equal(child.status, 0, `probe crashed: ${child.stderr}`);
      assert.equal(
        child.stderr,
        "",
        "rex child stderr leaked into the parent terminal — " +
          "sync rex calls must pin stdio so stderr stays captured on the error",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
