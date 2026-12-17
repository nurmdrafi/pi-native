import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  context: "Inspect context usage",
  web: "Draft a web search",
  recall: "Recall project resources",
  worktree: "Manage worktree commands",
}, () => import("./runtime.ts"));
