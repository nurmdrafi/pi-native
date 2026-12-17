import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendReport, registerReportRenderer } from "../shared/report-entry.ts";

import { matchLocalWorkflow } from "./workflow-intent.ts";

const TYPE = "pi-native-local-workflow";

export function registerWorkflowCommand(pi: ExtensionAPI): void {
  registerReportRenderer(pi, TYPE);
  const render = async (argv: string[], ctx: ExtensionContext, routed = false) => {
    const { runWorkflow } = await import("../../scripts/workflow.mjs");
    const result = await runWorkflow(argv, {
      cwd: ctx.cwd, sessionFile: ctx.sessionManager.getSessionFile(), interactive: true,
    });
    const title = result.code ? "Local workflow failed" : "Local workflow";
    appendReport(pi, TYPE, {
      title: routed ? title + ": " + argv.join(" ") : title,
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
  pi.on("input", async (event, ctx) => {
    if (event.source !== "interactive" || event.streamingBehavior || event.images?.length ||
        ctx.mode !== "tui" || !ctx.hasUI || !ctx.isIdle()) return;
    const argv = matchLocalWorkflow(event.text);
    if (!argv) return;
    await render(argv, ctx, true);
    return { action: "handled" };
  });
}
