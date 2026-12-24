import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";

export default configuredExtension("subagents", lazyCommands({
  workers: "Control worker tools",
  subagents: "Inspect or manage workers",
}, () => import("./runtime.ts"), undefined, undefined, undefined,
  !process.env.PI_SUBAGENT_NAME && process.env.PI_SUBAGENTS !== "1" ? ["subagent", "subagent_message"] : undefined));
