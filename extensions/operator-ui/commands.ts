import type { ExtensionAPI, SlashCommandInfo } from "@earendil-works/pi-coding-agent";

type Example = { args: string; label: string; description: string };
const examples: Record<string, Example[]> = {
  browser: [
    { args: "on", label: "on", description: "Enable the browser tool for this session" },
    { args: "pages", label: "pages", description: "Pick a live tab to grant or capture" },
    { args: "grant ", label: "grant ID", description: "Example: /browser grant 3" },
    { args: "verify ", label: "verify URL", description: "Example: /browser verify http://localhost:3000/settings" },
    { args: "evidence ", label: "evidence URL", description: "Save desktop and mobile evidence locally" },
    { args: "capture ", label: "capture ID [attach]", description: "Example: /browser capture 3 attach" },
    { args: "pick ", label: "pick ID", description: "Pick an element or drag a region in Chrome" },
    { args: "note ", label: "note ID [text|crop]", description: "Review a browser annotation before drafting it" },
    { args: "style ", label: "style ID PROPERTY VALUE", description: "Preview a temporary CSS change locally" },
    { args: "undo-style ", label: "undo-style ID", description: "Restore the picked element's inline style" },
    { args: "record ", label: "record ID [stop]", description: "Record a local click story or stop recording" },
    { args: "resume", label: "resume", description: "Resume paused browser tool calls" },
    { args: "pause", label: "pause", description: "Pause new browser tool calls" },
    { args: "off", label: "off", description: "Release Chrome and hide the browser tool" },
  ],
  worktree: [
    { args: "list", label: "list", description: "Show local Git worktrees" },
    { args: "add", label: "add", description: "Create a checkout and branch from HEAD" },
    { args: "open", label: "open", description: "Open a selected checkout in a new Pi session" },
  ],
};

export type CommandRow = { label: string; description: string; draft: string; search: string };
type Command = Pick<SlashCommandInfo, "name" | "description" | "source">;

export function commandRows(commands: Command[]): CommandRow[] {
  const seen = new Set<string>();
  const rows: CommandRow[] = [];
  for (const { name, description, source } of commands) {
    if (name === "commands" || !/^[a-z0-9][a-z0-9_.:@+-]*$/i.test(name) || seen.has(name)) continue;
    seen.add(name);
    const spec = Object.hasOwn(examples, name) ? examples[name] : undefined;
    if (spec) {
      for (const item of spec) {
        const label = item.label ? "/" + name + " " + item.label : "/" + name;
        rows.push({ label, description: item.description, draft: item.args ? "/" + name + " " + item.args : "/" + name, search: (label + " " + item.description).toLowerCase() });
      }
    } else {
      const summary = (description ?? source).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, 160);
      const label = "/" + name;
      rows.push({ label, description: summary, draft: label + (source === "skill" || source === "prompt" || name === "web" || name === "handoff" ? " " : ""), search: (label + " " + summary + " " + source).toLowerCase() });
    }
  }
  return rows;
}

export function findCommands(rows: CommandRow[], query: string): CommandRow[] {
  const words = query.toLowerCase().trim().replace(/^\//, "").split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const hits = rows.filter((row) => words.every((word) => row.search.includes(word)));
  const exact = "/" + words.join(" ");
  return hits.sort((a, b) => Number(b.label.toLowerCase().startsWith(exact)) - Number(a.label.toLowerCase().startsWith(exact)));
}

export function commandArguments(name: string) {
  return (prefix: string) => {
    const query = prefix.trimStart().toLowerCase();
    const matches = (examples[name] ?? []).filter(({ args }) => args && args.startsWith(query));
    return matches.length ? matches.map(({ args, label, description }) => ({ value: args, label, description })) : null;
  };
}

// Only list dependency-backed skills while their required tools are exposed.
// This is a local dispatcher, not model prompt routing. Direct manual skill commands remain available.
const skillToolDependencies: Readonly<Record<string, readonly string[]>> = {
  "skill:browser-tools": ["browser"],
};

export function availableCommands(pi: ExtensionAPI) {
  const active = new Set(pi.getActiveTools?.() ?? []);
  return commandRows(pi.getCommands().filter(command =>
    command.source !== "skill" || (pi.getSettings().enableSkillCommands !== false &&
      (skillToolDependencies[command.name] ?? []).every(tool => active.has(tool)))));
}

export function pickerCompletions(pi: ExtensionAPI, prefix: string) {
  const hits = findCommands(availableCommands(pi), prefix);
  return hits.length ? hits.slice(0, 15).map(row => ({ label: row.label, description: row.description,
    value: row.draft.slice(1).trimEnd() })) : null;
}

export function registerCommandPicker(pi: ExtensionAPI) {
  const available = () => availableCommands(pi);
  pi.registerCommand("commands", {
    description: "Find commands and examples, then draft a command in the composer",
    getArgumentCompletions(prefix) {
      return pickerCompletions(pi, prefix);
    },
    async handler(args, ctx) {
      if (ctx.mode !== "tui" || !ctx.hasUI) return;
      const rows = available();
      const { Input, SelectList, truncateToWidth } = await import("@earendil-works/pi-tui");
      const draft = await ctx.ui.custom<string | undefined>((tui, theme, keybindings, done) => {
        const input = new Input({ prompt: "Find command: ", placeholder: "search by name or action" });
        input.setValue(args.trim());
        const listTheme = {
          selectedPrefix: (value: string) => theme.fg("accent", value),
          selectedText: (value: string) => theme.fg("accent", value),
          description: (value: string) => theme.fg("muted", value),
          scrollInfo: (value: string) => theme.fg("dim", value),
          noMatch: (value: string) => theme.fg("dim", value),
        };
        const capacity = () => Math.max(1, Math.min(8, (tui.terminal?.rows ?? 24) - 3));
        let visible = capacity();
        const buildList = (selected?: string) => {
          const matches = findCommands(rows, input.getValue());
          const list = new SelectList(matches.map((row) =>
            ({ value: row.draft, label: row.label, description: row.description })), visible, listTheme);
          if (selected) list.setSelectedIndex(Math.max(0, matches.findIndex(row => row.draft === selected)));
          list.onSelect = (entry) => done(entry.value);
          list.onCancel = () => done(undefined);
          return list;
        };
        let list = buildList();
        return {
          get focused() { return input.focused; },
          set focused(value: boolean) { input.focused = value; },
          invalidate() { input.invalidate(); list.invalidate(); },
          render(width: number) {
            if (capacity() !== visible) {
              visible = capacity();
              list = buildList(list.getSelectedItem()?.value);
            }
            return [...input.render(width), ...list.render(width), truncateToWidth(theme.fg("dim", "Up/Down select · Enter drafts · Esc closes"), width)];
          },
          handleInput(key: string) {
            if (keybindings.matches(key, "tui.select.up") || keybindings.matches(key, "tui.select.down") ||
              keybindings.matches(key, "tui.select.pageUp") || keybindings.matches(key, "tui.select.pageDown") ||
              keybindings.matches(key, "tui.select.confirm") || keybindings.matches(key, "tui.select.cancel")) list.handleInput(key);
            else {
              const query = input.getValue();
              input.handleInput(key);
              if (query !== input.getValue()) list = buildList();
            }
            tui.requestRender();
          },
        };
      }, { blocked: { kind: "question", message: "Find command" } });
      if (draft !== undefined) ctx.ui.setEditorText(draft);
    },
  });
}
