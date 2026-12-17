import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { commandArguments } from "../operator-ui/commands.ts";
import { showReadOnly } from "../operator-ui/read-only.ts";

const run = promisify(execFile);
const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export function registerWorktree(pi: ExtensionAPI) {
  pi.registerCommand("worktree", {
    getArgumentCompletions: commandArguments("worktree"),
    description: "List Git worktrees, create a checkout, or prepare a session fork",
    handler: async (args, ctx) => {
      const action = args.trim();
      const git = async (...args: string[]) => (await run("git", args, { cwd: ctx.cwd, timeout: 30_000 })).stdout;
      try {
        if (!action || action === "list") {
          await showReadOnly(ctx.ui, "Git worktrees", await git("worktree", "list"));
          return;
        }
        if (action === "open") {
          if (!ctx.hasUI) return;
          const records = (await git("worktree", "list", "--porcelain", "-z")).split("\0\0");
          const roots = records.flatMap((record) => {
            const fields = record.split("\0");
            return fields[0].startsWith("worktree ") && !fields.some((field) => /^(bare$|prunable(?: |$))/.test(field))
              ? [fields[0].slice("worktree ".length)] : [];
          });
          const target = await ctx.ui.select("Choose a worktree", roots);
          if (!target || !roots.includes(target)) return;
          const source = ctx.sessionManager.getSessionFile();
          const persisted = source && await stat(source).then((file) => file.isFile() && file.size > 0, () => false);
          const fork = persisted && await ctx.ui.confirm("Fork this conversation into the selected worktree?", target);
          await showReadOnly(ctx.ui, "Start Pi in this worktree", `cd -- ${shellQuote(target)} && pi${fork ? ` --fork ${shellQuote(source)}` : ""}`);
          return;
        }
        if (action !== "add") {
          ctx.ui.notify("Usage: /worktree [list | add | open]", "error");
          return;
        }
        if (!ctx.hasUI) return;
        const branch = (await ctx.ui.input("New branch name"))?.trim();
        if (!branch) return;
        const validatedBranch = (await git("check-ref-format", "--branch", branch)).trim();
        if (validatedBranch !== branch) throw new Error("Enter a literal branch name.");
        const input = (await ctx.ui.input("Path for the new checkout"))?.trim();
        if (!input) return;
        const cwd = resolve(ctx.cwd, input);
        await git("worktree", "add", "-b", branch, "--", cwd, "HEAD");
        await showReadOnly(ctx.ui, "Open a terminal in this checkout and run pi", cwd);
      } catch {
        ctx.ui.notify("Worktree operation failed. Check the repository, branch name, and destination.", "error");
      }
    },
  });
}
