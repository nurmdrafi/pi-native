import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const run = promisify(execFile);

export function registerResources(pi: ExtensionAPI) {
  pi.registerCommand("recall", {
    description: "Recall a checked-in project lesson from .pi/lessons",
    handler: async (_args, ctx) => {
      try {
        const git = async (...args: string[]) => (await run("git", args, { cwd: ctx.cwd, timeout: 5_000 })).stdout;
        const root = (await git("rev-parse", "--show-toplevel")).trim();
        // Use committed blobs so a local replacement or symlink cannot change the selected source.
        const listing = await git("ls-tree", "--full-tree", "-r", "-z", "HEAD", "--", ".pi/lessons/");
        const notes = new Map<string, string>();
        for (const entry of listing.split("\0")) {
          const match = /^(100644|100755) blob ([a-f0-9]+)\t(.+\.md)$/.exec(entry);
          if (match) notes.set(match[3], match[2]);
        }
        if (!notes.size) {
          ctx.ui.notify("No checked-in Markdown lessons under .pi/lessons.", "info");
          return;
        }
        const picked = await ctx.ui.select("Recall a committed project lesson", [...notes.keys()]);
        if (!picked || !notes.has(picked)) return;
        const { stdout } = await run("git", ["cat-file", "blob", notes.get(picked)!], { cwd: root, maxBuffer: 4_000, timeout: 5_000 });
        const draft = await ctx.ui.editor("Review lesson before placing it in the composer", `Project lesson (${picked})\n\n${stdout.trim()}`);
        if (draft?.trim()) ctx.ui.setEditorText(draft);
      } catch {
        ctx.ui.notify("Cannot recall this project lesson. Check Git and the 4 KB lesson limit.", "error");
      }
    },
  });
}
