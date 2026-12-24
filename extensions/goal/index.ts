import { extensionDisabled } from "../shared/extension-settings.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readGoal } from "./state.ts";

// Only the command and a small session restore check are loaded until invoked.
export default function goalExtension(pi: ExtensionAPI) {
  if (extensionDisabled("goal")) return;
  let runtime: Promise<ReturnType<typeof import("./runtime.ts")["installGoal"]>> | undefined;
  async function ensure() {
    runtime ??= import("./runtime.ts").then(module => module.installGoal(pi));
    return runtime;
  }
  async function restore(ctx: ExtensionContext, resume = false) {
    const state = readGoal(ctx.sessionManager.getBranch());
    if (runtime || state) (await ensure()).restore(ctx, resume);
  }
  pi.on("session_start", (event, ctx) => restore(ctx, event.reason === "resume" || event.reason === "startup"));
  pi.on("session_tree", (_event, ctx) => restore(ctx));
  pi.registerCommand("goal", {
    description: "Set, inspect, pause, resume or clear a persistent goal",
    handler: async (args, ctx) => (await ensure()).command(args, ctx),
  });
}
