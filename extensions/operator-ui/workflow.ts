import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendReport, registerReportRenderer } from "../shared/report-entry.ts";

import { matchLocalWorkflow, suggestWorkflow } from "./workflow-intent.ts";

const TYPE = "pi-native-local-workflow";

export function registerWorkflowCommand(pi: ExtensionAPI): void {
  registerReportRenderer(pi, TYPE);
  const render = async (argv: string[], ctx: ExtensionContext, routed = false) => {
    const { runWorkflow } = await import("../../scripts/workflow.mjs");
    const sessionFile = ctx.sessionManager.getSessionFile();
    const result = routed && argv[0] === "session" && !sessionFile
      ? { code: 0, output: "No saved session yet." }
      : await runWorkflow(argv, { cwd: ctx.cwd, sessionFile, interactive: true });
    const title = routed
      ? (result.code ? "Could not complete the request" : "Result")
      : (result.code ? "Local workflow failed" : "Local workflow");
    appendReport(pi, TYPE, {
      title,
      sections: [{ lines: result.output.split("\n").map((text) => ({ text })) }],
    });
  };
  pi.registerCommand("workflow", {
    description: "Run a named local workflow without a model call",
    async handler(args, ctx) {
      if (ctx.mode !== "tui" || !ctx.hasUI) return;
      const input = args.trim();
      const patch = /^review\s+patch\s+(staged|unstaged)\s+(.+)$/u.exec(input);
      const argv = patch ? ["review", "patch", patch[1], patch[2]] : input.split(/\s+/).filter(Boolean);
      await render(argv, ctx);
    },
  });
  let pending: { prompt: string; route: string } | undefined;
  let firstRequest: { prompt: string; route: string } | undefined;
  pi.on("session_start", () => { pending = undefined; firstRequest = undefined; });
  pi.on("agent_end", () => { pending = undefined; firstRequest = undefined; });
  pi.on("input", async (event, ctx) => {
    pending = undefined;
    if (event.source !== "interactive" || event.streamingBehavior || event.images?.length ||
        ctx.mode !== "tui" || !ctx.hasUI || !ctx.isIdle()) return;
    const argv = matchLocalWorkflow(event.text);
    if (!argv) {
      const route = suggestWorkflow(event.text);
      if (route) pending = { prompt: event.text.trim(), route };
      return;
    }
    await render(argv, ctx, true);
    return { action: "handled" };
  });
  pi.on("before_agent_start", (event, ctx) => {
    const candidate = pending;
    pending = undefined;
    firstRequest = event.messageType === "user" && ctx.mode === "tui" &&
      !event.images?.length && candidate?.prompt === event.prompt.trim() ? candidate : undefined;
  });
  pi.on("context", (event, ctx) => {
    const candidate = firstRequest;
    firstRequest = undefined;
    if (!candidate || ctx.mode !== "tui" || !pi.getActiveTools().includes("pibash")) return;
    const last = event.messages.at(-1);
    if (last?.role !== "user") return;
    const content = typeof last.content === "string" ? last.content :
      last.content.length === 1 && last.content[0]?.type === "text" ? last.content[0].text : undefined;
    if (content?.trim() !== candidate.prompt) return;
    return {
      messages: [...event.messages, {
        role: "custom", customType: "pi-native-workflow-route-hint", display: false,
        content: 'If this fits the requested scope, run node "$HOME/.pi/agent/scripts/workflow.mjs" --agent ' +
          candidate.route + ' through the existing tool, then complete the rest of the task. ' +
          'Report the outcome, not the recipe. This does not authorize writes or override denials.',
        timestamp: Date.now(),
      }],
    };
  });

}
