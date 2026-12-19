import { copyToClipboard, type ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { Key, matchesKey, stripTerminalSequences, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

interface ResultOptions {
  /** Enable a deliberate handoff instead of closing on Enter. */
  acceptLabel?: string;
}

/** Inspect and copy output without opening a text editor or touching the model. */
export function showReadOnly(ui: ExtensionUIContext, title: string, value: string, options: ResultOptions = {}): Promise<boolean> {
  const text = stripTerminalSequences(value).replace(/\r\n?/g, "\n").replace(/\t/g, "  ")
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
  const lines = text.split("\n");
  return ui.custom<boolean>((tui, theme, _keys, done) => {
    let top = 0;
    let lastWidth = 0;
    let wrapped: string[] = [];
    let status = "";
    let copying = false;
    let closed = false;
    const height = () => Math.max(1, Math.min(14, tui.terminal.rows - 4));
    const move = (to: number) => { top = Math.max(0, Math.min(to, wrapped.length - height())); };
    return {
      capturesViewportInput: true,
      invalidate() { lastWidth = 0; },
      dispose() { closed = true; },
      render(width: number) {
        const columns = Math.max(1, width);
        if (columns !== lastWidth) {
          wrapped = lines.flatMap((line) => line ? wrapTextWithAnsi(line, columns) : [""]);
          lastWidth = columns;
        }
        move(top);
        const help = `↑↓ Scroll · C Copy · Enter ${options.acceptLabel ?? "Close"} · Esc Close`;
        const position = wrapped.length > height() ? `  ${top + 1}–${Math.min(top + height(), wrapped.length)}/${wrapped.length}` : "";
        return [
          truncateToWidth(theme.fg("accent", title), columns),
          ...wrapped.slice(top, top + height()),
          truncateToWidth(theme.fg("dim", (status ? status + " · " : "") + help + position), columns),
        ];
      },
      handleInput(key: string) {
        if (matchesKey(key, Key.escape) || matchesKey(key, Key.ctrl("c"))) return done(false);
        if (matchesKey(key, Key.enter)) return done(Boolean(options.acceptLabel));
        if (matchesKey(key, Key.up)) move(top - 1);
        else if (matchesKey(key, Key.down)) move(top + 1);
        else if (matchesKey(key, Key.pageUp)) move(top - height());
        else if (matchesKey(key, Key.pageDown)) move(top + height());
        else if (matchesKey(key, Key.home)) move(0);
        else if (matchesKey(key, Key.end)) move(wrapped.length);
        else if (matchesKey(key, "c") && !copying) {
          copying = true;
          void copyToClipboard(text).then(
            () => { status = "Copied"; },
            () => { status = "Clipboard unavailable"; },
          ).finally(() => {
            copying = false;
            if (!closed) tui.requestRender();
          });
        } else return;
        tui.requestRender();
      },
      handleMouse(event) {
        if (event.type !== "wheel" || !event.wheelDelta) return;
        move(top + event.wheelDelta);
        return { handled: true, render: true };
      },
    };
  }, { overlay: true, overlayOptions: { anchor: "bottom-center", width: "80%", minWidth: 24 } });
}
