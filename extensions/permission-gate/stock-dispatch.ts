import {
  createBashToolDefinition, createEditToolDefinition, createWriteToolDefinition,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { constants } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReviewedDispatch } from "./operation-consent.ts";

export function effectiveBashCommand(command: string, prefix?: string): string {
  return prefix ? `${prefix}\n${command}` : command;
}

/** Keep the stock schemas, renderers, and configured shell. Adding these
 * wrappers must not activate stock tools excluded by the user's profile. */
export function registerStockDispatchChecks(pi: ExtensionAPI): void {
  if (typeof pi.registerTool !== "function" || typeof pi.getSettings !== "function") return;
  const cwd = process.cwd();
  const edit = createEditToolDefinition(cwd);
  const write = createWriteToolDefinition(cwd);
  const bash = createBashToolDefinition(cwd);
  pi.registerTool({ ...edit, defaultActive: false, execute(...args) {
    // Check inside the host's file queue, just before the first mutation.
    return createEditToolDefinition(cwd, { operations: {
      readFile,
      access: path => access(path, constants.R_OK | constants.W_OK),
      writeFile: (path, content) => {
        checkReviewedDispatch(args[1], "edit", args[0], args[4]?.cwd || cwd, args[2]);
        return writeFile(path, content, "utf8");
      },
    } }).execute(...args);
  } });
  pi.registerTool({ ...write, defaultActive: false, execute(...args) {
    return createWriteToolDefinition(cwd, { operations: {
      mkdir: async (path) => {
        checkReviewedDispatch(args[1], "write", args[0], args[4]?.cwd || cwd, args[2]);
        await mkdir(path, { recursive: true });
      },
      writeFile: (path, content) => writeFile(path, content, "utf8"),
    } }).execute(...args);
  } });
  pi.registerTool({ ...bash, defaultActive: false, execute(...args) {
    const { shellCommandPrefix, shellPath } = pi.getSettings();
    checkReviewedDispatch(args[1], "bash", args[0], args[4]?.cwd || cwd, args[2],
      effectiveBashCommand(args[1].command, shellCommandPrefix), shellPath);
    const path = shellPath === "~" ? homedir() : shellPath?.startsWith("~/")
      ? join(homedir(), shellPath.slice(2)) : shellPath?.startsWith("file://") ? fileURLToPath(shellPath) : shellPath;
    return createBashToolDefinition(cwd, { commandPrefix: shellCommandPrefix, shellPath: path }).execute(...args);
  } });
}
