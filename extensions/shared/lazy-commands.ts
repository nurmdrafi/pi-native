import type {
  ExtensionAPI, ExtensionCommandContext, ExtensionContext, SessionStartEvent,
} from "@earendil-works/pi-coding-agent";

type Factory = (api: ExtensionAPI) => void | Promise<void>;
type Command = Parameters<ExtensionAPI["registerCommand"]>[1];
type Startup = (event: SessionStartEvent, ctx: ExtensionContext) => unknown;

export function lazyCommands(
  commands: Readonly<Record<string, string>>,
  load: () => Promise<{ default: Factory }>,
): Factory {
  return function (pi) {
    let menuRegistered = false;
    pi.on("session_start", () => {
      if (menuRegistered) return;
      menuRegistered = true;
      const existing = new Set(pi.getCommands().map(({ name }) => name));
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
    });
  };
}
