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
    const listTheme = {
      selectedPrefix: accent, selectedText: accent, description: muted, scrollInfo: muted, noMatch: muted,
    };
    let visibleCount = items.length;
    let list = new SelectList(items, visibleCount, listTheme);
    const kitty = getCapabilities().images === "kitty";
    const imageId = kitty ? allocateImageId() : undefined;
    // Keep list rows stationary when artwork replaces the loading or error message.
    const rowBudget = () => Math.max(2, Math.floor((tui.terminal?.rows ?? 24) * 0.9));
    const listTop = (width: number) => {
      const previewRows = kitty ? kittyPreviewRows : 6;
      return width >= minimumPreviewWidth && rowBudget() >= 1 + previewRows + items.length ? 1 + previewRows : 1;
    };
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

    function wireList() {
      list.onSelect = (item: SelectItem) => done(item.label);
      list.onCancel = () => done(undefined);
      list.onSelectionChange = (item: SelectItem) => { void preview(item.label); };
    }
    function syncList(width: number) {
      const available = rowBudget() - listTop(width);
      const count = Math.min(items.length, Math.max(1, available - (available < items.length ? 1 : 0)));
      if (count === visibleCount) return;
      const selected = list.getSelectedItem()?.value;
      visibleCount = count;
      list = new SelectList(items, count, listTheme);
      list.setSelectedIndex(Math.max(0, items.findIndex(item => item.value === selected)));
      wireList();
    }
    wireList();
    const initial = Math.max(0, pets.indexOf(current));
    if (initial > 0) list.setSelectedIndex(initial);
    void preview(items[initial].label);

    return {
      render(width: number) {
        syncList(width);
        const lines = [truncateToWidth(muted(title), width)];
        const top = listTop(width);
        if (top > 1) {
          lines.push(...(!artwork ? [truncateToWidth(muted(status), width)]
            : Array.isArray(artwork) ? artwork : artwork.render(width)));
          while (lines.length < top) lines.push("");
        }
        return [...lines, ...list.render(width)].slice(0, rowBudget());
      },
      handleInput(data: string) { list.handleInput(data); },
      handleMouse(event) {
        syncList(event.width);
        const y = event.y - listTop(event.width);
        if (event.type === "move" && y >= 0 && y < visibleCount) {
          const selected = items.findIndex(item => item.value === list.getSelectedItem()?.value);
          const start = Math.max(0, Math.min(selected - Math.floor(visibleCount / 2), items.length - visibleCount));
          const item = items[start + y];
          if (!item) return;
          if (list.getSelectedItem()?.value !== item.value) {
            list.setSelectedIndex(start + y);
            void preview(item.value);
            return { handled: true, render: true };
          }
        }
        if (event.type === "wheel" || (y >= 0 && y < visibleCount)) return list.handleMouse({ ...event, y });
      },
      capturesViewportInput: true,
      invalidate() { list.invalidate(); if (artwork instanceof Image) artwork.invalidate(); },
      dispose() { pending?.abort(); },
    };
  // Inline custom dialogs restore text with setText(), which moves Pi's
  // editor cursor to the end. An overlay restores focus without resetting it.
  }, { overlay: true, overlayOptions: { anchor: "bottom-center", width: "60%", minWidth: 24, maxHeight: "90%" },
    blocked: { kind: "question", message: title } });
}
