import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";
import { commandArguments } from "../operator-ui/commands.ts";

export default configuredExtension("session-inspection", lazyCommands({
  context: "Inspect context usage",
  web: "Draft a web search",
  recall: "Recall project resources",
  worktree: "Manage worktree commands",
}, () => import("./runtime.ts"), undefined, undefined, () => ({ worktree: commandArguments("worktree") })));
