import { lazyCommands } from "../shared/lazy-commands.ts";

export default lazyCommands({
  pet: "Show or choose a terminal pet",
  pets: "Choose or show a terminal pet",
}, () => import("./runtime.ts"));
