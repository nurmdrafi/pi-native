import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerCommandPicker } from "./commands.ts";

import { registerWorkflowCommand } from "./workflow.ts";
import { registerWorkflowTool } from "./workflow-tool.ts";

export default function operatorUi(pi: ExtensionAPI) {
  registerCommandPicker(pi);
  registerWorkflowCommand(pi);
  registerWorkflowTool(pi);
}
