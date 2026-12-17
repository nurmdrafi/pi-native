import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  commands: "Browse available commands",
  workflow: "Browse workflow commands",
}, () => import("./runtime.ts"));
