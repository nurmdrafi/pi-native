import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { extensionDisabled } from "./extension-settings.ts";

/** Only explicit global opt-out disables the gate; absent/malformed settings stay enabled. */
export function permissionGateEnabled(agentDir = getAgentDir()): boolean {
  return !extensionDisabled("permission-gate", agentDir);
}
