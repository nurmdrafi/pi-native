import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  pidx: "Enable or disable session-history lookup",
}, () => import("./runtime.ts"));
