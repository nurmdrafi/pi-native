import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Approximation only: UTF-8 input bytes are not provider token counts.
export function oversizedInput(text: string, contextWindow?: number): boolean {
  const limit = Math.min(128 * 1024, Math.max(8 * 1024, (contextWindow ?? 128 * 1024) * 0.75));
  return Buffer.byteLength(text, "utf8") > limit;
}

export function registerInputPreflight(pi: ExtensionAPI): void {
  pi.on("input", async (event, ctx) => {
    // Never intercept streaming, RPC, print mode, images, or internally generated prompts.
    if (event.source !== "interactive" || event.streamingBehavior || event.images?.length ||
        ctx.mode !== "tui" || !ctx.hasUI || !ctx.isIdle() || !oversizedInput(event.text, ctx.model?.contextWindow)) return;
    const bytes = Buffer.byteLength(event.text, "utf8");
    const send = "Submit unchanged (may exceed context)";
    const edit = "Restore full text to editor (split into chunks manually)";
    const choice = await ctx.ui.select(`Large input: ${bytes.toLocaleString()} UTF-8 bytes. Review before sending.`, [edit, send]);
    if (choice === send) return { action: "continue" };
    ctx.ui.setEditorText(event.text);
    return { action: "handled" };
  });
}
