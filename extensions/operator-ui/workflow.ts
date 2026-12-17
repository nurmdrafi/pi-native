import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { appendReport, registerReportRenderer } from "../shared/report-entry.ts";

const TYPE = "pi-native-local-workflow";

export function registerWorkflowCommand(pi: ExtensionAPI): void {
  registerReportRenderer(pi, TYPE);
  pi.registerCommand("workflow", {
    description: "Run a named local workflow without a model call",
    async handler(args, ctx) {
      if (ctx.mode !== "tui" || !ctx.hasUI) return;
      const { runWorkflow } = await import("../../scripts/workflow.mjs");
      const input = args.trim();
      const patch = /^review\s+patch\s+(staged|unstaged)\s+(.+)$/u.exec(input);
      const argv = patch ? ["review", "patch", patch[1], patch[2]] : input.split(/\s+/).filter(Boolean);
      const result = await runWorkflow(argv, {
        cwd: ctx.cwd, sessionFile: ctx.sessionManager.getSessionFile(), interactive: true,
      });
      appendReport(pi, TYPE, {
        title: result.code ? "Local workflow failed" : "Local workflow",
        sections: [{ lines: result.output.split("\n").map((text) => ({ text })) }],
      });
    },
  });
}
