import { type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { allocateImageId, getCapabilities, Image, SelectList, truncateToWidth, type SelectItem } from "@earendil-works/pi-tui";
import { blockFrame, loadPet, pets, tracks } from "./sprites.ts";

const title = "Choose a Codex pet";
const minimumPreviewWidth = 12;
const kittyPreviewRows = 9;

/**
 * Pick a pet sprite with a live preview: the highlighted sprite is rendered in the
 * terminal while the cursor moves, so the choice is visible before committing.
 * Falls back to a plain selector when custom components are unavailable.
 */
export async function choosePet(ctx: ExtensionContext, current: string): Promise<string | undefined> {
  if (typeof ctx.ui.custom !== "function") return ctx.ui.select(title, pets);
  return ctx.ui.custom<string | undefined>((tui, theme, _keybindings, done) => {
    const items: SelectItem[] = pets.map((label) => ({ value: label, label }));
    const accent = (text: string) => theme.fg("accent", text);
    const muted = (text: string) => theme.fg("muted", text);
    const list = new SelectList(items, items.length, {
      selectedPrefix: accent, selectedText: accent, description: muted, scrollInfo: muted, noMatch: muted,
    });
    const kitty = getCapabilities().images === "kitty";
    const imageId = kitty ? allocateImageId() : undefined;
    // Keep list rows stationary when artwork replaces the loading or error message.
    const listTop = (width: number) => 1 + (width < minimumPreviewWidth ? 0 : kitty ? kittyPreviewRows : 6);
    let pending: AbortController | undefined;
    let artwork: Image | string[] | undefined;
    let status = "";
    async function preview(pet: string) {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      artwork = undefined;
      status = `Loading ${pet} preview...`;
      tui.requestRender();
      try {
        const frames = await loadPet(pet, AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]));
        const png = frames.get(tracks.idle[0].index)!;
        // Send the original PNG; the larger placement preserves more detail in Rex.
        const next = kitty ? new Image(png.toString("base64"), "image/png", { fallbackColor: muted },
          { imageId, maxWidthCells: 18, maxHeightCells: kittyPreviewRows }) : await blockFrame(png);
        if (!controller.signal.aborted) { artwork = next; tui.requestRender(); }
      } catch {
        if (!controller.signal.aborted) { status = `${pet} preview unavailable`; tui.requestRender(); }
      }
    }

    list.onSelect = (item: SelectItem) => done(item.label);
    list.onCancel = () => done(undefined);
    list.onSelectionChange = (item: SelectItem) => { void preview(item.label); };
    const initial = Math.max(0, pets.indexOf(current));
    if (initial > 0) list.setSelectedIndex(initial);
    void preview(items[initial].label);

    return {
      render(width: number) {
        const lines = [truncateToWidth(muted(title), width)];
        const top = listTop(width);
        if (top > 1) {
          lines.push(...(!artwork ? [truncateToWidth(muted(status), width)]
            : Array.isArray(artwork) ? artwork : artwork.render(width)));
          while (lines.length < top) lines.push("");
        }
        return [...lines, ...list.render(width)];
      },
      handleInput(data: string) { list.handleInput(data); },
      handleMouse(event) {
        const y = event.y - listTop(event.width);
        if (event.type === "move" && y >= 0 && y < items.length) {
          const item = items[y];
          if (list.getSelectedItem()?.value !== item.value) {
            list.setSelectedIndex(y);
            void preview(item.value);
            return { handled: true, render: true };
          }
        }
        if (event.type === "wheel" || (y >= 0 && y < items.length)) return list.handleMouse({ ...event, y });
      },
      capturesViewportInput: true,
      invalidate() { list.invalidate(); if (artwork instanceof Image) artwork.invalidate(); },
      dispose() { pending?.abort(); },
    };
  }, { blocked: { kind: "question", message: title } });
}
