import { configuredExtension } from "../shared/extension-settings.ts";
import { lazyCommands } from "../shared/lazy-commands.ts";
import { pickerCompletions } from "./commands.ts";

export default configuredExtension("operator-ui", lazyCommands({
  commands: "Browse available commands",
  workflow: "Browse workflow commands",
}, () => import("./runtime.ts"), undefined, undefined, pi => ({ commands: prefix => pickerCompletions(pi, prefix) })));
