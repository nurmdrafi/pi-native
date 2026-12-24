import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";

export default configuredExtension("handoff", lazyCommands({
  handoff: "Prepare a session handoff",
}, () => import("./runtime.ts")));
