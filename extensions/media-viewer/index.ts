import { resolve } from "node:path";
import { createReadToolDefinition, detectSupportedImageMimeTypeFromFile, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";

/** Load with -e extensions/media-viewer/index.ts, then use /media on or off. */
export default function mediaViewer(pi: ExtensionAPI): void {
  let registered = false;
  pi.registerCommand("media", {
    description: "Enable or disable the image viewer tool (/media on|off)",
    handler: async (args, ctx) => {
      const mode = args.trim();
      if (mode !== "on" && mode !== "off") {
        ctx.ui.notify("Use /media on or /media off", "info");
        return;
      }
      if (mode === "on" && !registered) {
        const reader = createReadToolDefinition(ctx.cwd);
        pi.registerTool({
          name: "view_image",
          label: "view_image",
          description: "Attach a local image for visual inspection.",
          parameters: Type.Object({ path: Type.String({ minLength: 1 }) }),
          async execute(id, params, signal, update, context) {
            if (signal?.aborted) throw new Error("Operation aborted");
            const path = resolve(context.cwd, params.path);
            if (!await detectSupportedImageMimeTypeFromFile(path)) throw new Error("view_image: unsupported image");
            if (signal?.aborted) throw new Error("Operation aborted");
            const result = await reader.execute(id, { path }, signal, update, context);
            const images = result.content.filter(item => item.type === "image");
            if (!images.length) throw new Error("view_image: image could not be processed");
            return { content: images, details: undefined };
          },
        });
        registered = true;
      }
      const active = pi.getActiveTools().filter(name => name !== "view_image");
      if (mode === "on") active.push("view_image");
      pi.setActiveTools(active);
      ctx.ui.notify(`Image viewer ${mode === "on" ? "enabled" : "disabled"}`, "info");
    },
  });
}
