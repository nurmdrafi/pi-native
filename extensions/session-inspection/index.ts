import { buildSessionContext, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerWorktree } from "./worktree.ts";
import { registerResources } from "./resources.ts";
import { appendReport, registerReportRenderer, type ReportData, type ReportLine } from "../shared/report-entry.ts";

function humanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// "Compactions:" is the longest label; pad all labels to it for aligned values.
const label = (text: string): string => `${text}:`.padEnd(12) + " ";

export default function (pi: ExtensionAPI) {
  registerWorktree(pi);
  registerResources(pi);
  registerReportRenderer(pi, "context_report");
  pi.registerCommand("web", {
    description: "Draft an opt-in web search with source links",
    handler: async (args, ctx) => {
      const query = args.trim();
      if (!query) {
        ctx.ui.notify("Usage: /web <query or URL>", "info");
        return;
      }
      ctx.ui.setEditorText(`/skill:web-search ${query}\nCite direct source URLs alongside the claims they support.`);
    },
  });
  pi.registerCommand("context", {
    description: "Inspect context use and tool output on the current branch",
    handler: async (_args, ctx) => {
      const TOOL_BAR_WIDTH = 20;
      const usage = ctx.getContextUsage();
      const branch = ctx.sessionManager.getBranch();
      const compactions = branch.filter((entry) => entry.type === "compaction");
      const last = compactions.at(-1);
      const sizes = new Map<string, { calls: number; bytes: number }>();
      for (const result of buildSessionContext(branch).messages) {
        if (result.role !== "toolResult") continue;
        const stats = sizes.get(result.toolName) ?? { calls: 0, bytes: 0 };
        stats.calls++;
        for (const content of result.content) {
          if (content.type === "text") stats.bytes += Buffer.byteLength(content.text);
        }
        sizes.set(result.toolName, stats);
      }
      const tools = [...sizes].sort((a, b) => b[1].bytes - a[1].bytes);
      const nameWidth = tools.reduce((max, [tool]) => Math.max(max, tool.length), 5);
      const total = tools.reduce((sum, [, stats]) => sum + stats.bytes, 0);
      const maxBytes = tools[0]?.[1].bytes ?? 0;

      const tokensLine: ReportLine = usage?.tokens == null
        ? { label: label("Tokens"), text: "unavailable", kind: "dim" }
        : {
            label: label("Tokens"),
            kind: "accent",
            text: `${"█".repeat(Math.round(Math.min(1, usage.tokens / usage.contextWindow) * 24))}${"░".repeat(24 - Math.round(Math.min(1, usage.tokens / usage.contextWindow) * 24))}  ${Math.round((usage.tokens / usage.contextWindow) * 100)}% · ${usage.tokens} / ${usage.contextWindow} estimated`,
          };
      const compactionsLine: ReportLine = {
        label: label("Compactions"),
        text: `${compactions.length}${last ? ` · last at ${last.tokensBefore} tokens${usage?.tokens != null ? ` → ${usage.tokens} now` : ""}` : ""}`,
      };
      const data: ReportData = {
        title: "Context use",
        subtitle: `${humanBytes(total)} retained tool output`,
        sections: [
          {
            lines: [tokensLine, compactionsLine],
          },
          {
            heading: "Retained tool output (UTF-8 text bytes)",
            lines: tools.length
              ? tools.map(([tool, stats]) => {
                  const filled = Math.round((stats.bytes / maxBytes) * TOOL_BAR_WIDTH);
                  return {
                    text: `${tool.padEnd(nameWidth)}  ${humanBytes(stats.bytes).padStart(8)}  ${stats.calls} ${stats.calls === 1 ? "result" : "results"}  ${"█".repeat(filled)}${"░".repeat(TOOL_BAR_WIDTH - filled)}`,
                  };
                })
              : [{ text: "None" }],
          },
          {
            lines: [{ label: label("Total"), text: humanBytes(total) }],
          },
        ],
      };
      appendReport(pi, "context_report", data);
    },
  });
}
