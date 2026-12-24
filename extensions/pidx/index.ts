import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";
import { automaticToolMode, requestedTools, toolWasDisabled } from "../shared/requested-tools.ts";
import { isSessionRequest } from "../shared/session-request.ts";

export default configuredExtension("pidx", lazyCommands(
  { pidx: "Enable or disable session-history lookup" },
  () => import("./runtime.ts"),
  ctx => {
    const mode = automaticToolMode(ctx, "pidx");
    if (mode === "on") return ["pidx"];
    if (mode) return [];
    return requestedTools(ctx, ["pidx"]);
  },
  { tool: "pidx", matches: isSessionRequest, disabled: ctx => toolWasDisabled(ctx, "pidx") },
));
