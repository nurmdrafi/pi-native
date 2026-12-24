import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";
import { commandArguments } from "../operator-ui/commands.ts";

export default configuredExtension("chrome-devtools-mcp", lazyCommands({
  browser: "Control the browser feature",
}, () => import("./runtime.ts"), undefined, undefined, () => ({ browser: commandArguments("browser") }),
  !process.env.PI_SUBAGENT_NAME && process.env.BROWSER_TOOL !== "1" ? ["browser"] : undefined));
