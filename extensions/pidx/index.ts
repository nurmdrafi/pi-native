import { lazyCommands } from "../shared/lazy-commands.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function pidxLazy(pi: ExtensionAPI): void {
  let initialized = false;
  const load = async () => {
    const runtime = await import("./runtime.ts");
    return { default: (api: ExtensionAPI) => {
      if (!initialized) {
        initialized = true;
        runtime.default(api);
      }
    } };
  };

  pi.on("session_start", async (_event, ctx) => {
    let active = false;
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type !== "message" || entry.message.role !== "system") continue;
      const message = entry.message;
      for (const tool of message.toolsAdded ?? []) if (tool.name === "pidx") active = true;
      for (const tool of message.toolsRemoved ?? []) {
        if ((typeof tool === "string" ? tool : tool.name) === "pidx") active = false;
      }
    }
    if (!active) return;
    (await load()).default(pi);
    pi.setActiveTools([...new Set([...pi.getActiveTools(), "pidx"])]);
  });
  lazyCommands({ pidx: "Enable or disable session-history lookup" }, load)(pi);
}
