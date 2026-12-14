import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { allocateImageId, getCapabilities, Image, truncateToWidth } from "@earendil-works/pi-tui";
import { openOverlay, type OpenOverlay, type OverlayMode, type PetOverlay } from "./overlay.ts";
import { blockFrames, loadPet, pets, tracks } from "./sprites.ts";

const widget = "codex-pet";
const labels = { idle: "Idle", running: "Thinking", waiting: "Needs input", ready: "Ready", wave: "Purr", jump: "Fed" };
type State = keyof typeof tracks;
type Reaction = "ready" | "wave" | "jump";

export default function pet(pi: ExtensionAPI) { registerPet(pi, openOverlay); }

export function registerPet(pi: ExtensionAPI, launchOverlay: OpenOverlay, autoShow = process.platform === "darwin") {
  let name = pets[0];
  let visible = false;
  let running = false;
  let waiting = false;
  const tools = new Set<string>();
  let reaction: Reaction | undefined;
  let state: State = "idle";
  let step = 0;
  let repeats = 0;
  let requestRender: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  let overlay: { mode: OverlayMode; window: PetOverlay } | undefined;

  function label() { return state === "running" && tools.size ? "Using tools" : labels[state]; }

  function render(frames?: ReadonlyMap<number, Buffer>) {
    if (overlay) overlay.window.display(tracks[state][step].index, label(), frames);
    else requestRender?.();
  }

  function react(action: "pet" | "feed") {
    reaction = action === "pet" ? "wave" : "jump";
    refresh(true);
  }

  function schedule() {
    clearTimeout(timer);
    if (!visible) return;
    timer = setTimeout(() => {
      if (++step === tracks[state].length) {
        step = 0;
        if (reaction === state && ++repeats === 3) {
          reaction = undefined;
          refresh();
          return;
        }
      }
      render();
      schedule();
    }, tracks[state][step].ms);
    timer.unref();
  }

  function refresh(restart = false, frames?: ReadonlyMap<number, Buffer>) {
    const next = waiting ? "waiting" : reaction ?? (running ? "running" : "idle");
    if (!restart && state === next) return;
    state = next;
    step = repeats = 0;
    render(frames);
    schedule();
  }

  function stop() {
    pending?.abort();
    pending = undefined;
    overlay?.window.close();
    overlay = undefined;
    visible = false;
    reaction = undefined;
    requestRender = undefined;
    clearTimeout(timer);
  }

  pi.on("agent_start", () => { running = true; reaction = undefined; refresh(); });
  pi.on("tool_execution_start", ({ toolCallId }) => { tools.add(toolCallId); render(); });
  pi.on("tool_execution_end", ({ toolCallId }) => { tools.delete(toolCallId); render(); });
  pi.on("agent_settled", (event) => {
    running = false;
    tools.clear();
    reaction = visible && !event.aborted ? "ready" : undefined;
    refresh();
  });
  pi.on("ui_prompt_start", () => { waiting = true; refresh(); });
  pi.on("ui_prompt_end", () => { waiting = false; refresh(); });
  pi.on("session_shutdown", () => { stop(); running = waiting = false; tools.clear(); });

  const petCommand = {
    description: "Show a desktop pet, pin it to Rex, or show it in the terminal",
    async handler(args: string, ctx: ExtensionContext) {
      if (ctx.mode !== "tui") return;
      const command = args.trim() || "show";
      if (command === "hide") {
        stop();
        ctx.ui.setWidget(widget, undefined);
        return;
      }
      if (command === "pet" || command === "feed") {
        if (!visible) return ctx.ui.notify("Show a companion first with /pet.", "info");
        react(command);
        return;
      }
      if (!["show", "detach", "overlay", "widget", "choose"].includes(command)) {
        return ctx.ui.notify("Usage: /pet [show|detach|overlay|widget|choose|hide|pet|feed]", "info");
      }
      const mode = command === "choose" && visible ? overlay?.mode
        : command === "widget" ? undefined : command === "overlay" ? "attached" : "detached";
      const selection = command === "choose" ? await ctx.ui.select("Choose a Codex pet", pets) : name;
      if (!selection || (visible && selection === name && mode === overlay?.mode)) return;

      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
      try {
        const frames = await loadPet(selection, signal);
        if (mode) {
          let opened = overlay?.mode === mode ? overlay.window : undefined;
          if (!opened) {
            opened = await launchOverlay(mode, signal, (action) => {
              if (opened && overlay?.window === opened) react(action);
            }, () => {
              if (!opened || overlay?.window !== opened) return;
              stop();
              ctx.ui.notify("Desktop companion exited. Use /pet show to reopen it.", "warning");
            });
          }
          if (signal.aborted || pending !== controller) {
            if (opened !== overlay?.window) opened.close();
            signal.throwIfAborted();
            return;
          }
          if (overlay?.window !== opened) overlay?.window.close();
          overlay = { mode, window: opened };
          name = selection;
          visible = true;
          reaction = undefined;
          requestRender = undefined;
          ctx.ui.setWidget(widget, undefined);
          refresh(true, frames);
          return;
        }
        const kitty = getCapabilities().images === "kitty";
        const blocks = kitty ? undefined : await blockFrames(frames);
        signal.throwIfAborted();
        if (pending !== controller) return;
        overlay?.window.close();
        overlay = undefined;
        name = selection;
        visible = true;
        reaction = undefined;
        ctx.ui.setWidget(widget, (tui, theme) => {
          requestRender = () => tui.requestRender();
          const images = new Map<number, Image>();
          const imageId = kitty ? allocateImageId() : undefined;
          return {
            invalidate() { for (const image of images.values()) image.invalidate(); },
            render(width) {
              const title = truncateToWidth(theme.fg("muted", `${selection} | ${label()}`), width);
              if (width < 12) return [title];
              const { index } = tracks[state][step];
              if (blocks) return [title, ...blocks.get(index)!];
              let image = images.get(index);
              if (!image) {
                image = new Image(frames.get(index)!.toString("base64"), "image/png", {
                  fallbackColor: (text) => theme.fg("muted", text),
                }, { imageId, maxWidthCells: 12, maxHeightCells: 5 });
                images.set(index, image);
              }
              return [title, ...image.render(width)];
            },
          };
        });
        refresh(true);
      } catch (error) {
        if (!controller.signal.aborted) ctx.ui.notify(`Could not load ${selection}: ${String(error)}`, "warning");
      } finally {
        if (pending === controller) pending = undefined;
      }
    },
  };

  pi.registerCommand("pet", petCommand);
  pi.on("session_start", (event, ctx) => {
    if (autoShow && event.reason === "startup" && ctx.mode === "tui") {
      // Artwork and native startup must not delay the interactive prompt.
      void petCommand.handler("show", ctx);
    }
  });
}
