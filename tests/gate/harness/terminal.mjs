// Viewport for synthetic TUI dialogs; no real terminal or commands are used.
for (const [name, value] of Object.entries({ columns: 120, rows: 50 })) {
  if (process.stdout[name] === undefined) Object.defineProperty(process.stdout, name, { value, configurable: true, writable: true });
}

export async function presentTestConsent(ctx, preview, signal) {
  return ctx.ui?.confirm?.("Allow this destructive invocation?", preview, { signal }) ?? false;
}
