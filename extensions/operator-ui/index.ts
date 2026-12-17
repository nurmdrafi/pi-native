import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerCommandPicker } from "./commands.ts";

export default function operatorUi(pi: ExtensionAPI) {
  registerCommandPicker(pi);
}
