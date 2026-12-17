import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  workers: "Control worker tools",
  subagents: "Inspect or manage workers",
}, () => import("./runtime.ts"));
