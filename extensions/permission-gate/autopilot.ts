import type { ExtensionCommandContext, ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { execFileSync } from "node:child_process";
import { realpathSync, lstatSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { PROTECTED_PREFIX_RE } from "./rules/destructive.ts";

const USAGE = "Usage: /autopilot status | on <repo-relative-file>... | off | review [1]";
const NOT_ADMITTED = "Autopilot: tool is not admitted in read-only mode. It was not run; do not reroute.";
const BAD_READ = "Autopilot: read is not eligible. Use a canonical absolute path to an ordinary file in the armed repository.";
const PARKED = "Autopilot: Parked an unselected file read; it was not run. See /autopilot review. Continue only independent, authorized work or end the turn.";
const CHANGED = "Autopilot: state changed before admission; the tool was not run.";
const MAX_COUNT = 999;
const MAX_FILES = 16;
const READ_KEYS = new Set(["path", "offset", "limit", "hits"]);

function interactive(ctx: ExtensionContext): boolean {
  return ctx.mode === "tui" && ctx.hasUI && !process.env.PI_SUBAGENT_NAME;
}

function plainRelative(path: string): boolean {
  return path.split("/").every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part) &&
    !/(?:^|[_.-])(?:secrets?|credentials?|tokens?|passwords?|private[_.-]?keys?|id_rsa|id_ed25519|service[_.-]?accounts?)(?:[_.-]|$)|^(?:auth\.json|netrc)$|\.(?:env|pem|key|p12|pfx|kdbx)$/i.test(part));
}

function fileIdentity(root: string, path: string): string | undefined {
  if (!isAbsolute(path) || path !== resolve(path) || !plainRelative(relative(root, path))) return;
  // Every piread dispatch route, including Pi's image reader, receives the
  // same canonical absolute spelling. Reject links and special files.
  if (PROTECTED_PREFIX_RE.test(path)) return;
  try {
    const stat = lstatSync(path, { bigint: true });
    if (stat.isFile() && stat.nlink === 1n && realpathSync(path) === path) return `${stat.dev}:${stat.ino}`;
  } catch { /* a missing or unresolvable file is not eligible */ }
}

function readPath(input: Record<string, unknown>): string | undefined {
  if (!input || typeof input.path !== "string" || Object.keys(input).some((key) => !READ_KEYS.has(key))) return;
  const { offset, limit, hits } = input;
  const pageArg = (value: unknown) => value == null || (typeof value === "number" && Number.isSafeInteger(value) && value > 0);
  if (!pageArg(offset) || !pageArg(limit)) return;
  if (hits != null && (typeof hits !== "string" || hits.length === 0 || offset != null || limit != null)) return;
  return input.path;
}

export function createAutopilot(yoloActive: () => boolean) {
  let workspace: { cwd: string; root: string } | undefined;
  let selected: ReadonlyMap<string, string> | undefined;
  let attempts = 0;
  let generation = 0;

  return {
    active: () => selected !== undefined,
    reset() {
      generation++;
      workspace = undefined;
      selected = undefined;
      attempts = 0;
    },
    command(args: string, ctx: ExtensionCommandContext) {
      const [action = "status", ...rest] = args.trim().split(/\s+/).filter(Boolean);
      const notify = (message: string) => ctx.ui.notify(message, "info");
      if (action === "status" && !rest.length) return notify(selected && workspace
        ? `Autopilot ON (read-only): ${workspace.root}; ${selected.size} selected; ${attempts ? 1 : 0} review item(s).`
        : `Autopilot OFF; ${attempts ? 1 : 0} review item(s).`);
      if (action === "review" && rest.length <= 1) {
        if (rest.length && rest[0] !== "1") return notify("Invalid review page.");
        return notify(attempts ? `#1: piread — unselected file (${attempts > MAX_COUNT ? `${MAX_COUNT}+` : attempts} attempts).` : "No parked actions.");
      }
      if (action === "off" && !rest.length) {
        if (selected) generation++;
        selected = undefined;
        return notify("Autopilot OFF. Existing permission rules still apply.");
      }
      if (action !== "on" || !rest.length || rest.length > MAX_FILES) return notify(USAGE);
      if (!interactive(ctx)) return notify("Autopilot requires a top-level interactive Pi session.");
      if (yoloActive()) return notify("Turn /yolo off before enabling Autopilot.");
      if (selected) return notify("Autopilot already ON. Turn it off before selecting files again.");
      try {
        const cwd = realpathSync(ctx.cwd);
        const root = realpathSync(execFileSync("git", ["rev-parse", "--show-toplevel"], {
          cwd, timeout: 1000, maxBuffer: 4096, encoding: "utf8",
          env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
          stdio: ["ignore", "pipe", "ignore"],
        }).replace(/\n$/, ""));
        const subdir = relative(root, cwd);
        if ((subdir && !plainRelative(subdir)) || /[^\x20-\x7e]| +$/.test(root) ||
          (workspace && (workspace.cwd !== cwd || workspace.root !== root)))
          return notify("Autopilot cannot pin this workspace. Start a new session at the repository root.");
        const files = new Map<string, string>();
        for (const entry of rest) {
          if (!plainRelative(entry)) return notify("Autopilot: a selected path is not eligible.");
          const path = resolve(root, entry);
          const identity = fileIdentity(root, path);
          if (!identity) return notify("Autopilot: a selected path is not eligible.");
          files.set(path, identity);
        }
        workspace = { cwd, root };
        generation++;
        selected = files;
        return notify(`Autopilot ON (read-only): ${files.size} selected. Use canonical absolute piread paths. Select only files you intend to share with the model.`);
      } catch {
        return notify("Autopilot needs an unambiguous local Git workspace.");
      }
    },
    async guard(
      event: ToolCallEvent,
      ctx: ExtensionContext,
      check: () => Promise<{ block: true; reason: string } | undefined>,
    ): Promise<{ block: true; reason: string } | undefined> {
      const snapshot = generation;
      const block = (reason: string) => ({ block: true as const, reason });
      if (!selected || !workspace) {
        const result = await check();
        return snapshot === generation ? result : block(CHANGED);
      }
      if (yoloActive()) return block("Autopilot: mode conflict with /yolo; the tool was not run.");
      if (!interactive(ctx) || event.toolName !== "piread" || event.parentToolCallId !== undefined) return block(NOT_ADMITTED);
      const { cwd, root } = workspace;
      const sameWorkspace = () => {
        try { return realpathSync(ctx.cwd) === cwd && realpathSync(root) === root; }
        catch { return false; }
      };
      if (!sameWorkspace()) return block("Autopilot: workspace changed. Turn the mode off; the tool was not run.");
      const path = readPath(event.input);
      const identity = path && path === path.trim() && fileIdentity(root, path);
      if (!path || !identity) return block(BAD_READ);
      const expected = selected.get(path);
      if (expected === undefined) {
        attempts = Math.min(attempts + 1, MAX_COUNT + 1);
        return block(PARKED);
      }
      if (expected !== identity) return block(CHANGED);
      const result = await check();
      if (result) return result;
      if (snapshot !== generation || yoloActive() || !sameWorkspace() || event.input.path !== path || fileIdentity(root, path) !== identity) return block(CHANGED);
      return undefined;
    },
  };
}
