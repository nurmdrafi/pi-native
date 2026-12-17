import type {
  ExtensionAPI, ExtensionCommandContext, ExtensionContext, SessionStartEvent,
} from "@earendil-works/pi-coding-agent";

type Factory = (api: ExtensionAPI) => void | Promise<void>;
type Definition = {
  commands: Readonly<Record<string, string>>;
  load: () => Promise<{ default: Factory }>;
};

export const features: readonly Definition[] = [
  { commands: { pets: "Choose or show a terminal pet" }, load: () => import("../pet/index.ts") },
  { commands: { pidx: "Enable or disable session-history lookup" }, load: () => import("../pidx/index.ts") },
  { commands: { browser: "Control the browser feature" }, load: () => import("../chrome-devtools-mcp/index.ts") },
  { commands: { workers: "Control worker tools", subagents: "Inspect or manage workers" }, load: () => import("../subagents/index.ts") },
  { commands: { handoff: "Prepare a session handoff" }, load: () => import("../handoff/index.ts") },
  {
    commands: { context: "Inspect context usage", web: "Draft a web search", recall: "Recall project resources", worktree: "Manage worktree commands" },
    load: () => import("../session-inspection/index.ts"),
  },
  { commands: { commands: "Browse available commands", workflow: "Browse workflow commands" }, load: () => import("../operator-ui/index.ts") },
];

type Command = Parameters<ExtensionAPI["registerCommand"]>[1];
type Startup = (event: SessionStartEvent, ctx: ExtensionContext) => unknown;

export function registerFeatures(pi: ExtensionAPI, definitions = features) {
  let menuRegistered = false;
  pi.on("session_start", () => {
    if (menuRegistered) return;
    menuRegistered = true;
    const existing = new Set(pi.getCommands().map(({ name }) => name));
    for (const { commands, load } of definitions) {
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
          description,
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
    pi.registerCommand("features", {
      description: "Show FreeHand’s optional extensions",
      handler: async (_args, ctx) => {
        const commands = definitions.flatMap(({ commands }) => Object.keys(commands)).map(name => `/${name}`);
        ctx.ui.notify([
          `On demand: ${commands.join(", ")}`,
          'For session-wide maintenance or error logging, explicitly launch with pi -e and extensions/self-heal/index.ts or extensions/tool-errors/index.ts.',
        ].join("\n"), "info");
      },
    });
  });
}

export default registerFeatures;
