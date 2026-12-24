import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Only an explicit false in the global agent settings disables the gate. */
export function permissionGateEnabled(agentDir = getAgentDir()): boolean {
  try {
    const settings = JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8").replace(/^\uFEFF/, ""));
    return settings?.permissionGateEnabled !== false;
  } catch {
    return true;
  }
}
