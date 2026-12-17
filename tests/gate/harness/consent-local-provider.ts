// No HTTP, credentials, sessions, or destructive commands. Two harmless
// writes to new files in a fake HOME exercise the real host's parallel batch.
import { createAssistantMessageEventStream, type AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { appendFileSync } from "node:fs";
import { join } from "node:path";

export default function (pi: ExtensionAPI): void {
  let sent = false;
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  pi.registerProvider("consent-fixture", {
    baseUrl: "http://127.0.0.1:1", apiKey: "offline-fixture", api: "consent-fixture-api",
    models: [{ id: "local", name: "Fixture", input: ["text"], cost, contextWindow: 32000, maxTokens: 100, reasoning: false }],
    streamSimple(model) {
      const content: AssistantMessage["content"] = sent ? [{ type: "text", text: "Fixture finished" }]
        : ["first", "second"].map(id => ({ type: "toolCall", id, name: "write",
          arguments: { path: join(process.env.HOME!, ".ssh", id), content: `fixture-${id}-content\n` } }));
      const reason = sent ? "stop" : "toolUse";
      sent = true;
      const message: AssistantMessage = { role: "assistant", content, stopReason: reason,
        provider: model.provider, api: model.api, model: model.id, timestamp: Date.now(),
        usage: { input: 0, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 1, cost } };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "done", reason, message });
      stream.end();
      return stream;
    },
  });
  pi.on("agent_end", (event) => {
    for (const message of event.messages) {
      if (message.role !== "toolResult") continue;
      appendFileSync("outcomes.jsonl", JSON.stringify({ id: message.toolCallId,
        error: message.isError, content: message.content }) + "\n");
    }
    setTimeout(() => process.exit(0), 200);
  });
}
