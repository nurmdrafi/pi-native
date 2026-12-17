// Copied to a disposable OMP session by competitor-omp.sh. Never sends a
// prompt to a provider: the RPC input only invokes our local slash command.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cases, outcomeCounts, verifyCase } from "./competitor-fixtures.mjs";

export default function register(pi) {
  pi.registerCommand("edit-fixtures", {
    description: "Run synthetic edit recovery fixtures with the installed OMP tools",
    async handler(_args, ctx) {
      const { createAgentSession, SessionManager } = pi.pi;
      const { session } = await createAgentSession({
        cwd: ctx.cwd,
        modelRegistry: ctx.modelRegistry,
        model: ctx.model,
        sessionManager: SessionManager.inMemory(),
        toolNames: ["read", "edit"],
        restrictToolNames: true,
        enableMCP: false,
        enableLsp: false,
      });
      try {
        const read = session.getToolByName("read");
        const edit = session.getToolByName("edit");
        assert.ok(read && edit, "installed OMP must provide both registered tools");
        const path = join(ctx.cwd, "fixture.txt");
        const disk = { write: (text) => writeFileSync(path, text), read: () => readFileSync(path) };
        let id = 0;
        async function execute(tool, args) {
          try {
            const result = await tool.execute(String(++id), args);
            return { ok: !result.isError, text: result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n") };
          } catch (error) {
            return { ok: false, text: String(error?.message ?? error) };
          }
        }
        const adapter = {
          async read() {
            const result = await execute(read, { path: "fixture.txt" });
            if (!result.ok) return result;
            const tag = /^\[fixture\.txt#([A-F0-9]{4})\]$/m.exec(result.text)?.[1];
            const lines = [...result.text.matchAll(/^(\d+):target = [^\r\n]+$/gm)];
            assert.ok(tag, "read must report the observed hashline snapshot");
            assert.equal(lines.length, 1, "read must report exactly one observed target line");
            return { ...result, handle: { tag, line: Number(lines[0][1]) } };
          },
          async edit({ tag, line }, value) {
            return execute(edit, { input: `[fixture.txt#${tag}]\nPUT ${line}.=${line}:\n+target = ${value}\n` });
          },
        };
        const runs = Number(process.env.BENCH_RUNS);
        assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 200);
        const report = [];
        for (const fixture of cases) {
          const samples = [];
          for (let i = -5; i < runs; i++) {
            const sample = await verifyCase(fixture, disk, adapter);
            if (i >= 0) samples.push(sample);
          }
          const p = (key, ratio) => samples.map((row) => row[key]).sort((a, b) => a - b)[Math.ceil(runs * ratio) - 1];
          report.push({ arm: "oh-my-pi-19.7.0", case: fixture.id, passes: fixture.classifyAmbiguity ? runs - outcomeCounts(samples).unsafe : runs,
            ...(fixture.classifyAmbiguity ? outcomeCounts(samples) : {}),
            ...(fixture.allowDirectRecovery ? { direct_passes: samples.filter((row) => row.recoveredDirectly).length } : {}), calls: p("calls", .5),
            text_bytes_p50: p("textBytes", .5), p50_ms: p("elapsedMs", .5), p95_ms: p("elapsedMs", .95) });
        }
        writeFileSync(process.env.OUT, report.map((row) => JSON.stringify(row)).join("\n") + "\n");
      } finally {
        await session.dispose();
      }
    },
  });
}
