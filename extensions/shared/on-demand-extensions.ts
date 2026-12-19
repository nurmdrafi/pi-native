import type { ExtensionAPI, ExtensionContext, SessionStartEvent } from "@earendil-works/pi-coding-agent";
import { featureEnabled, requestedTools } from "./requested-tools.ts";

type Factory = (api: ExtensionAPI) => void | Promise<void>;
const catalog: Record<string, { load: () => Promise<{ default: Factory }>; tool?: string; command?: string }> = {
  "media-viewer": { load: () => import("../media-viewer/index.ts"), command: "media" },
  "permission-gate": { load: () => import("../permission-gate/index.ts"), command: "permissions" },
  piread: { load: () => import("../piread/index.ts"), tool: "piread" },
  piedit: { load: () => import("../piedit/index.ts"), tool: "piedit" },
  piwrite: { load: () => import("../piwrite/index.ts"), tool: "piwrite" },
  "self-heal": { load: () => import("../self-heal/index.ts") },
  "tool-errors": { load: () => import("../tool-errors/index.ts") },
};

/** Optional extensions are initialized only after an explicit session command. */
export function registerOnDemandExtensions(pi: ExtensionAPI): void {
  if (!pi.registerCommand) return;
  const loaded = new Map<string, Promise<void>>();
  type Command = Parameters<ExtensionAPI["registerCommand"]>[1];
  const handlers = new Map<string, Command>();
  const installedTriggers = new Set<string>();
  const triggers: Record<string, string> = { media: "media-viewer", piread: "piread", piedit: "piedit", piwrite: "piwrite" };
  const nativeNames = Object.keys(catalog).filter(name => catalog[name].tool);
  const selectionEntry = "freehand-native-tool-selection";
  function selected(ctx: ExtensionContext): string[] {
    const branch = ctx.sessionManager.getBranch();
    for (let i = branch.length - 1; i >= 0; i--) {
      const entry = branch[i];
      if (entry.type !== "custom" || entry.customType !== selectionEntry) continue;
      const names = (entry.data as { names?: unknown } | undefined)?.names;
      if (Array.isArray(names)) return nativeNames.filter(name => names.includes(name));
    }
    return requestedTools(ctx, nativeNames);
  }
  function recordSelection() {
    pi.appendEntry(selectionEntry, { names: nativeNames.filter(name => pi.getActiveTools().includes(name)) });
  }
  async function enable(name: string, ctx: ExtensionContext): Promise<boolean> {
    if (name === "self-heal" && !loaded.has(name) &&
        (!ctx.hasUI || !await ctx.ui.confirm("Enable self-heal?", "Its startup sync can modify shell configuration and native tool links."))) {
      ctx.ui.notify("Self-heal was not loaded", "info");
      return false;
    }
    const entry = catalog[name];
    if (!loaded.has(name) && (entry.tool && pi.getAllTools().some(t => t.name === entry.tool) ||
        entry.command && pi.getCommands().some(c => c.name === entry.command && !installedTriggers.has(c.name)))) {
      ctx.ui.notify(`${name} is already loaded`, "info");
      return false;
    }
    try {
      let ready = loaded.get(name);
      if (!ready) {
        ready = (async () => {
          const { default: factory } = await entry.load();
          const startup: ((event: SessionStartEvent, context: ExtensionContext) => unknown)[] = [];
          const api = new Proxy(pi, {
            get(target, key) {
              if (key === "registerCommand") return (command: string, options: Command) => {
                if (triggers[command] === name) handlers.set(command, options);
                else target.registerCommand(command, options);
              };
              if (key === "on") return (event: string, handler: typeof startup[number]) => {
                if (event === "session_start") startup.push(handler);
                return Reflect.apply(target.on, target, [event, handler]);
              };
              return Reflect.get(target, key);
            },
          });
          await factory(api);
          for (const handler of startup) await handler({ type: "session_start", reason: "reload" }, ctx);
        })();
        loaded.set(name, ready);
      }
      await ready;
      // Registration survives tool deactivation. Every explicit opt-in must
      // restore the active tool set without registering the extension twice.
      if (entry.tool && !pi.getActiveTools().includes(entry.tool))
        pi.setActiveTools([...pi.getActiveTools(), entry.tool]);
      return true;
    } catch (error) {
      ctx.ui.notify(`${name}: ${error instanceof Error ? error.message : String(error)}. Reload the session before retrying.`, "error");
      return false;
    }
  }
  // Slash triggers stay registered and route to the loaded feature thereafter.
  async function restore(ctx: ExtensionContext) {
    if (!ctx?.sessionManager) return;
    for (const name of selected(ctx)) await enable(name, ctx);
    if (featureEnabled(ctx, "media")) await enable("media-viewer", ctx);
  }
  pi.on("session_tree", (_event, ctx) => {
    const wanted = new Set(selected(ctx));
    pi.setActiveTools(pi.getActiveTools().filter(name => !nativeNames.includes(name) || wanted.has(name)));
    return restore(ctx);
  });
  pi.on("session_start", async (_event, ctx) => {
    const existing = new Set(pi.getCommands().map(c => c.name));
    const tools = new Set(pi.getAllTools().map(t => t.name));
    for (const [command, name] of Object.entries(triggers)) {
      if (existing.has(command) || tools.has(command)) continue;
      installedTriggers.add(command);
      pi.registerCommand(command, {
        description: `Load ${name} for this session`,
        handler: async (args, ctx) => {
          if (!await enable(name, ctx)) return;
          const handler = handlers.get(command);
          if (handler) await handler.handler(args, ctx);
          else ctx.ui.notify(`${name} is enabled for this session`, "info");
          if (catalog[name].tool) recordSelection();
        },
      });
    }
    await restore(ctx);
  });
  pi.registerCommand("extension", {
    description: "List or load optional extensions for this session (/extension [on NAME])",
    handler: async (args, ctx) => {
      const [action, name, extra] = args.trim().split(/\s+/);
      if (!action || action === "list") {
        ctx.ui.notify(`Optional extensions: ${Object.keys(catalog).join(", ")}`, "info");
        return;
      }
      if (action !== "on" || !name || extra || !Object.hasOwn(catalog, name)) {
        ctx.ui.notify("Use /extension on NAME or /extension list", "warning");
        return;
      }
      if (await enable(name, ctx)) {
        if (catalog[name].tool) recordSelection();
        ctx.ui.notify(`${name} loaded for this session`, "info");
      }
    },
  });
}
