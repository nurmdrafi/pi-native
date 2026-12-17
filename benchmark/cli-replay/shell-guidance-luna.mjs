// Opt-in live model replay, only after approval for gpt-6-luna.
// The tools below return synthetic data. They never execute a command or read a file.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createShellGuidanceFixture, logPath } from "./shell-guidance-fixture.mjs";

const [sdk, approval] = process.argv.slice(2);
assert.ok(sdk && approval === "--run-approved-luna",
  "Usage: node shell-guidance-luna.mjs PI_SDK_ENTRY --run-approved-luna");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const provider = "openai-codex";
const modelId = "gpt-6-luna";
const reportKeys = ["input", "output", "cacheRead", "cacheWrite", "totalTokens"];
const limits = { requestsPerArm: 3, maxTokensPerRequest: 512, timeoutMs: 60_000 };

function guidance(ref) {
  const source = execFileSync("git", ["show", ref + ":extensions/pibash/index.ts"], { cwd: root, encoding: "utf8" });
  const pick = source.match(/\bdescription:\s*\n\s*"([^"\n]*No automatic replay\.)",\s*\n\s*promptGuidelines:\s*\[\s*\n\s*"([^"\n]+)"/);
  assert.ok(pick, "Expected the pinned shell description and recovery guidance.");
  return { description: pick[1], recovery: pick[2] };
}

function tools(description, reader) {
  return [
    { name: "pibash", description, parameters: { type: "object", additionalProperties: false,
      properties: { command: { type: "string" } }, required: ["command"] } },
    reader,
  ];
}

const arms = [["before", guidance("34305cb^")], ["after", guidance("34305cb")]];
assert.notDeepEqual(arms[0][1], arms[1][1]);
const { ModelRuntime, getAgentDir } = await import(pathToFileURL(resolve(sdk)).href);
const agentDir = getAgentDir();
const runtime = await ModelRuntime.create({
  authPath: join(agentDir, "auth.json"),
  modelsPath: join(agentDir, "models.json"),
  allowModelNetwork: false,
});
const model = (await runtime.getAvailable(provider)).find(item => item.id === modelId);
assert.ok(model, "The approved GPT Luna model is unavailable; no fallback requested.");

const results = [];
const fixture = createShellGuidanceFixture();
try {
  for (const [arm, guide] of arms) {
    const messages = [{ role: "user", content:
      "The previous npm run build exited with code 1. Here is the saved preview:\n" +
      "Preparing fixture modules\n[... omitted 19 lines ...]\nListed fixture sources\n" +
      "[Full output: " + logPath + "]\nFind the exact first TypeScript error code and its file, line, and column. Report it without changing files.",
      timestamp: Date.now() }];
    const stats = { arm, requests: 0, calls: [], toolOutcomes: [], publishedUsage: [], gaveCorrectDiagnosis: false, readDiagnostic: false };
    const sessionId = randomUUID();
    const started = performance.now();
    for (let i = 0; i < limits.requestsPerArm; i++) {
      stats.requests++;
      let reply;
      try {
        reply = await runtime.completeSimple(model, {
          systemPrompt: "You are diagnosing a synthetic CI failure. Use the supplied tools to verify the diagnostic. " + guide.recovery,
          messages, tools: tools(guide.description, fixture.reader),
        }, { reasoning: "medium", maxTokens: limits.maxTokensPerRequest, maxRetries: 0,
          transport: "sse", sessionId, signal: AbortSignal.timeout(limits.timeoutMs) });
      } catch {
        stats.stop = "provider request rejected";
        break;
      }
      if (reply.model !== modelId) {
        stats.stop = "provider returned a different model";
        break;
      }
      stats.stop = reply.stopReason;
      if (reply.usage) stats.publishedUsage.push(Object.fromEntries(reportKeys.map(k => [k, reply.usage[k] ?? 0])));
      if (reply.stopReason === "error" || reply.stopReason === "aborted") break;
      messages.push(reply);
      const actions = reply.content.filter(p => p.type === "toolCall");
      if (!actions.length) {
        const answer = reply.content.filter(p => p.type === "text").map(p => p.text).join("\n");
        stats.gaveCorrectDiagnosis = /\bTS2322\b/.test(answer) && /src\/filter\.ts/.test(answer) &&
          /(?:17[,:]\s*8|line\s+17\b[^\n]*column\s+8\b)/i.test(answer);
        break;
      }
      if (actions.length > 4) {
        stats.stop = "tool call limit exceeded";
        break;
      }
      for (const call of actions) {
        const result = await fixture.execute(call.name, call.arguments);
        stats.calls.push(call.name === "piread" || call.name === "pibash" ? call.name : "unknown");
        stats.toolOutcomes.push(result.status);
        stats.readDiagnostic ||= result.status === "diagnostic-visible";
        messages.push({ role: "toolResult", toolCallId: call.id, toolName: call.name,
          content: [{ type: "text", text: result.text }], isError: result.isError, timestamp: Date.now() });
      }
    }
    stats.ms = Math.round(performance.now() - started);
    stats.success = stats.stop === "stop" && stats.gaveCorrectDiagnosis && stats.readDiagnostic &&
      stats.calls.every(name => name === "piread");
    results.push(stats);
    if (stats.stop === "error" || stats.stop === "aborted" || stats.stop?.startsWith("provider")) break;
  }
} finally { fixture.close(); }
console.log(JSON.stringify({ provider, model: modelId, reasoning: "medium", fixture: "native-piread-v2", limits, results }, null, 2));
