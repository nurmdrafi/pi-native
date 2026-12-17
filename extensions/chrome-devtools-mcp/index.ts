import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  browser: "Control the browser feature",
}, () => import("./runtime.ts"));
