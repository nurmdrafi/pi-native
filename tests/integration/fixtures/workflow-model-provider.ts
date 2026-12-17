// Deterministic local provider: no HTTP, credentials, or model inference.
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { writeFileSync } from "node:fs";

export default function fixture(pi: ExtensionAPI): void {
  const nested: { parent: string; command: string }[] = [];
  let turn = 0;
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  pi.registerProvider("workflow-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "fixture", api: "workflow-fixture-api",
    models: [{ id: "local", name: "Fixture", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      const sequence = [
        { group: "review", args: ["summary"] },
        { group: "check", args: ["staged-whitespace"] },
      ];
      const current = sequence[turn];
      const content: AssistantMessage["content"] = current
        ? [{ type: "toolCall", id: "fixture-" + turn, name: "workflow_run", arguments: current }]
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
    if (event.toolName !== "pibash" || !event.parentToolCallId) return;
    const command = (event.input as { command: string }).command;
    nested.push({ parent: event.parentToolCallId, command });
    if (command.includes("staged-whitespace")) return { block: true, reason: "Fixture permission denial." };
  });
  pi.on("agent_end", (event) => {
    const results = event.messages.filter((message) => message.role === "toolResult").map((message) =>
      ({ id: message.toolCallId, error: Boolean(message.isError), content: message.content }));
    writeFileSync("workflow-outcomes.json", JSON.stringify({ results, nested }));
  });
}
