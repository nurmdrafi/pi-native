import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  handoff: "Prepare a session handoff",
}, () => import("./runtime.ts"));
