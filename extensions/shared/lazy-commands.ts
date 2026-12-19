import type {
  BeforeAgentStartEvent, ExtensionAPI, ExtensionContext, SessionStartEvent,
} from "@earendil-works/pi-coding-agent";
import { automaticToolMode, requestedTools, type AutomaticToolMode } from "./requested-tools.ts";

type Factory = (api: ExtensionAPI) => void | Promise<void>;
type Command = Parameters<ExtensionAPI["registerCommand"]>[1];
type Startup = (event: SessionStartEvent, ctx: ExtensionContext) => unknown;

export function lazyCommands(
  commands: Readonly<Record<string, string>>,
  load: () => Promise<{ default: Factory }>,
  restoreTools?: (ctx: ExtensionContext) => string[],
  automatic?: { tool: string; matches: (event: BeforeAgentStartEvent) => boolean; disabled: (ctx: ExtensionContext) => boolean },
  completions?: (pi: ExtensionAPI) => Record<string, NonNullable<Command["getArgumentCompletions"]>>,
  branchTools?: readonly string[],
): Factory {
  return function (pi) {
    let menuRegistered = false;
    const handlers = new Map<string, Command>();
    let ready: Promise<void> | undefined;
    let autoDisabled = false;
    let autoOwned = false;
    const branchEntry = branchTools ? `freehand-feature-tools:${branchTools[0]}` : undefined;
    function wantedBranchTools(ctx: ExtensionContext): string[] {
      if (!branchTools || !branchEntry || !ctx?.sessionManager) return [];
      const entries = ctx.sessionManager.getBranch();
      for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        if (entry.type !== "custom" || entry.customType !== branchEntry) continue;
        const tools = (entry.data as { tools?: unknown } | undefined)?.tools;
        if (Array.isArray(tools)) return branchTools.filter(name => tools.includes(name));
      }
      return requestedTools(ctx, branchTools);
    }
    const recordMode = (mode: AutomaticToolMode) => {
      if (automatic) pi.appendEntry(`freehand-tool-mode:${automatic.tool}`, { mode });
    };
    function restoreMode(ctx: ExtensionContext) {
      if (!automatic) return;
      const mode = automaticToolMode(ctx, automatic.tool);
      autoOwned = false;
      autoDisabled = mode ? mode === "off" : automatic.disabled(ctx);
      if (mode === "auto" || mode === "idle" || mode === "off") {
        pi.setActiveTools(pi.getActiveTools().filter(name => name !== automatic.tool));
        if (mode === "auto") recordMode("idle");
      }
    }
    const init = (ctx: ExtensionContext) => ready ??= (async () => {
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
    async function restore(ctx: ExtensionContext) {
      const tools = branchTools ? wantedBranchTools(ctx) : restoreTools?.(ctx) ?? [];
      if (!tools.length) return;
      await init(ctx);
      pi.setActiveTools([...new Set([...pi.getActiveTools(), ...tools])]);
    }
    if (automatic) pi.on("before_agent_start", async (event, ctx) => {
      if (event.systemPromptOptions.customPrompt || event.systemPromptOptions.forceSystemPrompt !== undefined ||
          autoDisabled || !automatic.matches(event) || pi.getActiveTools().includes(automatic.tool)) return;
      try {
        await init(ctx);
        pi.setActiveTools([...new Set([...pi.getActiveTools(), automatic.tool])]);
        // The host may exclude this tool through its allowlist.
        if (!pi.getActiveTools().includes(automatic.tool)) return;
        autoOwned = true;
        recordMode("auto");
      } catch (error) {
        ctx.ui.notify(`/${automatic.tool}: ${error instanceof Error ? error.message : String(error)}`, "error");
      }
    });
    if (automatic) pi.on("agent_settled", () => {
      if (!autoOwned) return;
      pi.setActiveTools(pi.getActiveTools().filter(name => name !== automatic.tool));
      autoOwned = false;
      recordMode("idle");
    });
    if (restoreTools || automatic || branchTools) pi.on("session_tree", (_event, ctx) => {
      restoreMode(ctx);
      if (branchTools) {
        const wanted = new Set(wantedBranchTools(ctx));
        pi.setActiveTools(pi.getActiveTools().filter(name => !branchTools.includes(name) || wanted.has(name)));
      }
      if (automatic) {
        const wanted = restoreTools?.(ctx) ?? [];
        if (!wanted.includes(automatic.tool))
          pi.setActiveTools(pi.getActiveTools().filter(name => name !== automatic.tool));
      }
      return restore(ctx);
    });
    pi.on("session_start", async (_event, ctx) => {
      restoreMode(ctx);
      if (menuRegistered) return restore(ctx);
      menuRegistered = true;
      const existing = new Set(pi.getCommands().map(({ name }) => name));
      for (const [name, description] of Object.entries(commands)) {
        if (existing.has(name)) continue;
        pi.registerCommand(name, {
          description,
          getArgumentCompletions: prefix => {
            const complete = handlers.get(name)?.getArgumentCompletions ?? completions?.(pi)[name];
            return complete?.(prefix) ?? null;
          },
          handler: async (args, ctx) => {
            try {
              await init(ctx);
              const command = handlers.get(name);
              if (!command) throw new Error("Feature did not register its command");
              await command.handler(args, ctx);
              if (branchTools && branchEntry) {
                const active = pi.getActiveTools();
                pi.appendEntry(branchEntry, { tools: branchTools.filter(tool => active.includes(tool)) });
              }
              if (automatic && name === automatic.tool && ["", "on", "off"].includes(args.trim().toLowerCase())) {
                autoDisabled = !pi.getActiveTools().includes(automatic.tool);
                autoOwned = false;
                recordMode(autoDisabled ? "off" : "on");
              }
            } catch (error) {
              ctx.ui.notify(`/${name}: ${error instanceof Error ? error.message : String(error)}`, "error");
            }
          },
        });
      }
      await restore(ctx);
    });
  };
}
