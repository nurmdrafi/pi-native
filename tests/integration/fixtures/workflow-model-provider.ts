// Deterministic local provider: no HTTP, credentials, or model inference.
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default function fixture(pi: ExtensionAPI): void {
  const called: { nested: boolean; command: string }[] = [];
  const declarations: string[][] = [];
  const scenario = process.env.WORKFLOW_FIXTURE_CASE ?? "permission";
  const scripts = fileURLToPath(new URL("../../../scripts/workflows/", import.meta.url));
  const quote = (word: string) => "'" + word.replace(/'/g, "'\\''") + "'";
  const command = (file: string, ...args: string[]) => ["node", quote(scripts + file), ...args.map(quote)].join(" ");
  const counts = command("review/inventory.mjs", "summary");
  const whitespace = command("check/staged-whitespace.mjs");
  const sequences: Record<string, string[]> = {
    permission: [counts, whitespace],
    compound: [counts, whitespace],
    unmatched: [],
    "default-loadout": [],
    unsupported: [command("check/skill.mjs", "../bad")],
  };
  if (!Object.hasOwn(sequences, scenario)) throw new Error("Unknown workflow fixture case.");
  let turn = 0;
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  pi.registerProvider("workflow-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "fixture", api: "workflow-fixture-api",
    models: [{ id: "local", name: "Fixture", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model, context) {
      // Pi can send tool declarations as deltas in system messages.
      const names = new Set<string>();
      for (const message of context.messages) {
        if (message.role !== "system") continue;
        for (const tool of message.toolsRemoved ?? []) names.delete(tool.name);
        for (const tool of message.toolsAdded ?? []) names.add(tool.name);
      }
      declarations.push([...names]);
      const current = sequences[scenario][turn];
      const content: AssistantMessage["content"] = current
        ? [{ type: "toolCall", id: "fixture-" + turn, name: "superbash", arguments: { command: current, timeout: 10 } }]
        : [{ type: "text", text: "Fixture finished" }];
      turn++;
      const reason = current ? "toolUse" : "stop";
      const message: AssistantMessage = {
        role: "assistant", content, stopReason: reason, provider: model.provider, api: model.api,
        model: model.id, timestamp: Date.now(),
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost },
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "done", reason, message });
      stream.end();
      return stream;
    },
  });
  pi.on("tool_call", (event) => {
    if (event.toolName !== "superbash") return;
    const command = (event.input as { command: string }).command;
    called.push({ nested: Boolean(event.parentToolCallId), command });
    if (scenario === "permission" && command.includes("staged-whitespace")) {
      return { block: true, reason: "Fixture permission denial." };
    }
  });
  pi.on("agent_end", (event) => {
    const results = event.messages.filter((message) => message.role === "toolResult").map((message) =>
      ({ id: message.toolCallId, error: Boolean(message.isError), content: message.content }));
    writeFileSync("workflow-outcomes.json", JSON.stringify({ results, called, declarations }));
  });
}
