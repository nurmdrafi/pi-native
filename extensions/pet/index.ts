import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";

export default configuredExtension("pet", lazyCommands({
  pets: "Choose or show a terminal pet",
}, () => import("./runtime.ts")));
