import type {
  ExtensionAPI, ExtensionCommandContext, ExtensionContext, SessionStartEvent,
} from "@earendil-works/pi-coding-agent";

type Factory = (api: ExtensionAPI) => void | Promise<void>;
type Definition = {
  name: string;
  commands: Readonly<Record<string, string>>;
  load: () => Promise<{ default: Factory }>;
};

export const features: readonly Definition[] = [
  { commands: { pets: "Choose or show a terminal pet" }, name: "pet", load: () => import("../pet/index.ts") },
  { commands: { pidx: "Enable or disable session-history lookup" }, name: "pidx", load: () => import("../pidx/index.ts") },
  { commands: { browser: "Control the browser feature" }, name: "chrome-devtools-mcp", load: () => import("../chrome-devtools-mcp/index.ts") },
  { commands: { workers: "Control worker tools", subagents: "Inspect or manage workers" }, name: "subagents", load: () => import("../subagents/index.ts") },
  { commands: { handoff: "Prepare a session handoff" }, name: "handoff", load: () => import("../handoff/index.ts") },
  {
    commands: { context: "Inspect context usage", web: "Draft a web search", recall: "Recall project resources", worktree: "Manage worktree commands" },
    name: "session-inspection", load: () => import("../session-inspection/index.ts"),
  },
  { commands: { commands: "Browse available commands", workflow: "Browse workflow commands" }, name: "operator-ui", load: () => import("../operator-ui/index.ts") },
];

type Command = Parameters<ExtensionAPI["registerCommand"]>[1];
type Startup = (event: SessionStartEvent, ctx: ExtensionContext) => unknown;

export function registerFeatures(pi: ExtensionAPI, definitions = features, withCatalog = true) {
  let menuRegistered = false;
  pi.on("session_start", () => {
    if (menuRegistered) return;
    menuRegistered = true;
    const existing = new Set(pi.getCommands().map(({ name }) => name));
    for (const { name: featureName, commands, load } of definitions) {
      const handlers = new Map<string, Command>();
      let ready: Promise<void> | undefined;
      const init = (ctx: ExtensionCommandContext) => ready ??= (async () => {
        const { default: factory } = await load();
        const startup: Startup[] = [];
        const api = new Proxy(pi, {
          get(target, key) {
            if (key === "registerCommand") return (name: string, options: Command) => {
              if (Object.hasOwn(commands, name)) handlers.set(name, options);
              else target.registerCommand(name, options);
            };
            if (key === "on") return (event: string, handler: Startup) => {
              if (event === "session_start") startup.push(handler);
              return Reflect.apply(target.on, target, [event, handler]);
            };
            return Reflect.get(target, key);
          },
        });
        await factory(api);
        // Initialize state for this already-running session, without firing
        // startup-only behavior (such as opening the desktop pet).
        for (const handler of startup) await handler({ type: "session_start", reason: "reload" }, ctx);
      })();
      for (const [name, description] of Object.entries(commands)) {
        if (existing.has(name)) continue;
        pi.registerCommand(name, {
          description: `${featureName}: ${description}`,
          handler: async (args, ctx) => {
            try {
              await init(ctx);
              const command = handlers.get(name);
              if (!command) throw new Error("Feature did not register its command");
              await command.handler(args, ctx);
            } catch (error) {
              ctx.ui.notify(`/${name}: ${error instanceof Error ? error.message : String(error)}`, "error");
            }
          },
        });
      }
    }
    if (withCatalog) registerCatalog(pi, definitions);
  });
}

export function registerCatalog(pi: ExtensionAPI, definitions = features) {
  pi.registerCommand("features", {
    description: "List optional extensions by name",
    handler: async (_args, ctx) => {
      const rows = definitions.map(({ name, commands }) =>
        `${name}: ${Object.keys(commands).map(command => `/${command}`).join(", ")}`);
      ctx.ui.notify([
        "On-demand extensions:",
        ...rows,
        "self-heal and tool-errors: explicit pi -e launch only",
      ].join("\n"), "info");
    },
  });
}

export function namedFeature(name: string): Factory {
  const definition = features.find(feature => feature.name === name);
  if (!definition) throw new Error(`Unknown optional extension: ${name}`);
  return pi => registerFeatures(pi, [definition], false);
}

export default registerFeatures;
