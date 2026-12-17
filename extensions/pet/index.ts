import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { allocateImageId, getCapabilities, Image, truncateToWidth } from "@earendil-works/pi-tui";
import { openOverlay, type OpenOverlay, type OverlayCallbacks, type OverlayMode, type PetOverlay } from "./overlay.ts";
import type { CloseReason, RemoteState } from "./hub.ts";
import { choosePet } from "./choose.ts";
import { blockFrames, loadPet, pets, tracks } from "./sprites.ts";

const widget = "codex-pet";
const labels = { idle: "Idle", running: "Thinking", waiting: "Needs input", ready: "Ready", wave: "Purr", jump: "Fed" };
type State = keyof typeof tracks;
type Reaction = "ready" | "wave" | "jump";
// An unanswered prompt should not be hidden behind background work.
const rank: Record<State, number> = { wave: 4, jump: 4, waiting: 3, ready: 2, running: 1, idle: 0 };
const tracked = (state: string): state is State => Object.hasOwn(tracks, state);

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
  let reactionTimer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let localAt = 0;
  let localKey = "";
  let remotes: readonly RemoteState[] = [];
  let remoteLabel: string | undefined;
  let requestRender: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  let overlay: { mode: OverlayMode; window: PetOverlay } | undefined;

  function label() { return remoteLabel ?? (state === "running" && tools.size ? "Using tools" : labels[state]); }

  function render(frames?: ReadonlyMap<number, Buffer>) {
    if (overlay) overlay.window.display(tracks[state][step].index, label(), frames, state);
    else requestRender?.();
  }

  function setReaction(next?: Reaction) {
    clearTimeout(reactionTimer);
    reaction = next;
    if (next) {
      const duration = tracks[next].reduce((sum, frame) => sum + frame.ms, 0) * 3;
      reactionTimer = setTimeout(() => { reaction = undefined; refresh(); }, duration);
      reactionTimer.unref();
    }
  }

  function react(action: "pet" | "feed") {
    setReaction(action === "pet" ? "wave" : "jump");
    refresh(true);
  }

  function schedule() {
    clearTimeout(timer);
    if (!visible || overlay?.window.role === "client") return;
    timer = setTimeout(() => {
      step = (step + 1) % tracks[state].length;
      render();
      schedule();
    }, tracks[state][step].ms);
    timer.unref();
  }

  // The pet shows the most active session, not just this one.
  function active(): { state: State; label: string | undefined } {
    const local: State = waiting ? "waiting" : reaction === "wave" || reaction === "jump" ? reaction
      : running ? "running" : reaction ?? "idle";
    const key = `${local}:${local === "running" && tools.size > 0}`;
    if (key !== localKey) { localKey = key; localAt = Date.now(); }
    let winner = { state: local, at: localAt, label: undefined as string | undefined };
    if (overlay?.window.role === "owner") for (const remote of remotes) {
      if (!tracked(remote.state)) continue;
      if (rank[remote.state] > rank[winner.state] ||
          (rank[remote.state] === rank[winner.state] && remote.at >= winner.at)) {
        winner = { ...remote, state: remote.state };
      }
    }
    if (winner.label !== undefined) return winner;
    return { state: local, label: undefined };
  }

  function refresh(restart = false, frames?: ReadonlyMap<number, Buffer>) {
    const next = active();
    if (!restart && state === next.state && remoteLabel === next.label) { render(frames); return; }
    state = next.state;
    remoteLabel = next.label;
    step = 0;
    render(frames);
    schedule();
  }

  function stop(reason: CloseReason = "release") {
    clearTimeout(retry);
    retry = undefined;
    pending?.abort();
    pending = undefined;
    overlay?.window.close(reason);
    overlay = undefined;
    visible = false;
    remotes = [];
    remoteLabel = undefined;
    setReaction();
    requestRender = undefined;
    clearTimeout(timer);
  }

  pi.on("agent_start", () => { running = true; setReaction(); refresh(); });
  pi.on("tool_execution_start", ({ toolCallId }) => { tools.add(toolCallId); refresh(); });
  pi.on("tool_execution_end", ({ toolCallId }) => { tools.delete(toolCallId); refresh(); });
  pi.on("agent_settled", (event) => {
    running = false;
    tools.clear();
    setReaction(visible && !event.aborted ? "ready" : undefined);
    refresh();
  });
  pi.on("ui_prompt_start", () => { waiting = true; refresh(); });
  pi.on("ui_prompt_end", () => { waiting = false; refresh(); });
  pi.on("session_shutdown", () => { stop(); running = waiting = false; tools.clear(); });

  async function open(selection: string, mode: OverlayMode | undefined, ctx: ExtensionContext, selecting = false) {
    clearTimeout(retry);
    retry = undefined;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
    let opened: PetOverlay | undefined;
    const callbacks: OverlayCallbacks = {
      react(action) {
        if (opened && overlay?.window === opened) react(action);
      },
      disconnected({ shutdown, owner }) {
        if (!opened || overlay?.window !== opened) return;
        stop();
        if (shutdown) return;
        if (owner) {
          ctx.ui.notify("Desktop companion exited. Use /pet show to reopen it.", "warning");
          return;
        }
        // The owning session is gone: adopt the shared pet after a short stagger so
        // one session wins the claim and the rest reconnect as reporters.
        retry = setTimeout(() => { void petCommand.handler("show", ctx); }, 150 + Math.random() * 350);
        retry.unref();
      },
      remote(states) {
        if (!opened || overlay?.window !== opened) return;
        remotes = states;
        refresh();
      },
      hide() {
        if (!opened || overlay?.window !== opened) return;
        stop("hide");
        ctx.ui.notify("Pet hidden from another Pi session.", "info");
      },
      choose(wanted) {
        if (!opened || overlay?.window !== opened || !visible || wanted === name || !pets.includes(wanted)) return;
        void open(wanted, overlay?.mode, ctx);
      },
    };
    try {
      const frames = await loadPet(selection, signal);
      if (mode) {
        opened = overlay?.mode === mode ? overlay.window : undefined;
        if (!opened) {
          opened = await launchOverlay(mode, signal, callbacks);
        }
        if (signal.aborted || pending !== controller) {
          if (opened !== overlay?.window) opened.close("release");
          signal.throwIfAborted();
          return;
        }
        const previous = overlay?.window;
        if (previous !== opened) previous?.close("switch");
        overlay = { mode, window: opened };
        name = selection;
        visible = true;
        setReaction();
        requestRender = undefined;
        remotes = opened.states ?? (previous === opened ? remotes : []);
        remoteLabel = undefined;
        ctx.ui.setWidget(widget, undefined);
        refresh(true, frames);
        // A reporting session cannot redraw the shared sprite itself; ask the owner.
        if (selecting) opened.choose?.(selection);
        return;
      }
      const kitty = getCapabilities().images === "kitty";
      const blocks = kitty ? undefined : await blockFrames(frames);
      signal.throwIfAborted();
      if (pending !== controller) return;
      overlay?.window.close("release");
      overlay = undefined;
      name = selection;
      visible = true;
      setReaction();
      remotes = [];
      remoteLabel = undefined;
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
  }

  const petCommand = {
    description: "Show a desktop pet, pin it to Rex, or show it in the terminal",
    async handler(args: string, ctx: ExtensionContext) {
      if (ctx.mode !== "tui") return;
      const input = args.trim();
      const command = input || (visible || pending ? "hide" : "show");
      if (command === "hide" || command === "off") {
        stop("hide");
        ctx.ui.setWidget(widget, undefined);
        return;
      }
      if (command === "pet" || command === "feed") {
        if (!visible) return ctx.ui.notify("Show a companion first with /pet.", "info");
        react(command);
        return;
      }
      const selecting = command === "choose" || command.startsWith("choose ");
      const wanted = command.startsWith("choose ") ? command.slice(7).trim() : undefined;
      if (wanted && !pets.some((pet) => pet.toLowerCase() === wanted.toLowerCase())) {
        return ctx.ui.notify("Unknown pet. Use /pets to see available companions.", "warning");
      }
      if (!selecting && !["show", "detach", "overlay", "widget"].includes(command)) {
        return ctx.ui.notify("Usage: /pet [show|detach|overlay|widget|choose|hide|off|pet|feed]", "info");
      }
      const mode = selecting && visible ? overlay?.mode
        : command === "widget" ? undefined : command === "overlay" ? "attached" : "detached";
      const selection = wanted
        ? pets.find((pet) => pet.toLowerCase() === wanted.toLowerCase())
        : selecting ? await choosePet(ctx, name) : name;
      if (!selection || (visible && selection === name && mode === overlay?.mode &&
        !(selecting && overlay?.window.role === "client"))) return;
      const opening = open(selection, mode, ctx, selecting);
      // A bare /pet is a toggle, not a modal action. Returning immediately
      // keeps the editor independent of sprite downloads and native startup.
      if (!input) return;
      await opening;
    },
  };

  pi.registerCommand("pet", petCommand);
  pi.registerCommand("pets", {
    description: "Choose a pet by name, open the picker, or use /pets off",
    handler: (args, ctx) => {
      const value = args.trim();
      return petCommand.handler(value.toLowerCase() === "off" ? "off" : value ? "choose " + value : "choose", ctx);
    },
  });
  pi.on("session_start", (event, ctx) => {
    if (autoShow && event.reason === "startup" && ctx.mode === "tui") {
      // Artwork and native startup must not delay the interactive prompt.
      void petCommand.handler("show", ctx);
    }
  });
}
