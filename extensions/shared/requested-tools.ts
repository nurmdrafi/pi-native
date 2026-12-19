import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

/** Resolve the latest recorded tool changes on the current session branch. */
export function requestedTools(ctx: ExtensionContext, names: readonly string[]): string[] {
  const allowed = new Set(names);
  const seen = new Set<string>();
  const active: string[] = [];
  const branch = ctx.sessionManager.getBranch();
  for (let i = branch.length - 1; i >= 0 && seen.size < allowed.size; i--) {
    const entry = branch[i];
    if (entry.type !== "message" || entry.message.role !== "system") continue;
    // Pi applies additions after removals within the same system message.
    for (const tool of entry.message.toolsAdded ?? []) {
      if (allowed.has(tool.name) && !seen.has(tool.name)) {
        seen.add(tool.name);
        active.push(tool.name);
      }
    }
    for (const tool of entry.message.toolsRemoved ?? []) {
      const name = typeof tool === "string" ? tool : tool.name;
      if (allowed.has(name)) seen.add(name);
    }
  }
  return active;
}

export function toolWasDisabled(ctx: ExtensionContext, name: string): boolean {
  const branch = ctx.sessionManager.getBranch();
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type !== "message" || entry.message.role !== "system") continue;
    if (entry.message.toolsAdded?.some(tool => tool.name === name)) return false;
    if (entry.message.toolsRemoved?.some(tool => (typeof tool === "string" ? tool : tool.name) === name)) return true;
  }
  return false;
}

export type AutomaticToolMode = "auto" | "idle" | "on" | "off";

export function featureEnabled(ctx: ExtensionContext, feature: string): boolean {
  const branch = ctx.sessionManager.getBranch();
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type === "custom" && entry.customType === `freehand-feature:${feature}`)
      return (entry.data as { enabled?: unknown } | undefined)?.enabled === true;
  }
  return false;
}
export function automaticToolMode(ctx: ExtensionContext, name: string): AutomaticToolMode | undefined {
  const branch = ctx.sessionManager.getBranch();
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type !== "custom" || entry.customType !== `freehand-tool-mode:${name}`) continue;
    const mode = (entry.data as { mode?: unknown } | undefined)?.mode;
    if (mode === "auto" || mode === "idle" || mode === "on" || mode === "off") return mode;
  }
  return undefined;
}
