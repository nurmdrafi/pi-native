import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { callBrowser } from "./runtime.ts";
import { webOrigin } from "./access.mjs";
import { showReadOnly } from "../operator-ui/read-only.ts";
// The CLI exports pure helpers. It only starts Playwright at its own entry point.
import { localUrl, playwrightDraft, validateStory } from "./story.mjs";

const run = promisify(execFile);
const script = fileURLToPath(new URL("../../scripts/pi-browser.mjs", import.meta.url));
type BrowserCall = typeof callBrowser;

async function extract(result: Awaited<ReturnType<BrowserCall>>): Promise<string> {
  if (result.details.fullPath) return readFile(result.details.fullPath, "utf8");
  return result.content.flatMap((entry) => entry.type === "text" ? [entry.text] : []).join("\n");
}

export async function browserWorkflow(arg: string, ctx: ExtensionCommandContext, call: BrowserCall) {
  const [command, ...words] = arg.split(/\s+/);
  if (!["pick", "note", "style", "undo-style", "record", "verify", "evidence"].includes(command)) return false;
  if (ctx.mode !== "tui" || !ctx.hasUI) return true;
  try {
    if (command === "verify" || command === "evidence") {
      const [input] = words;
      if (words.length !== 1) throw new Error("Usage: /browser " + command + " <localhost URL>");
      const url = localUrl(input);
      const expected = await ctx.ui.input("Expected visible text (optional)", "Exact visible text");
      if (expected === undefined) return true;
      const argv = [script, command, url.href, ...(expected ? ["--expect", expected] : [])];
      const story = await ctx.ui.input("Recorded story.json to replay (optional)");
      if (story === undefined) return true;
      let approvedStory: string | undefined;
      if (story) {
        const recording = validateStory(JSON.parse(await readFile(story, "utf8")));
        const actions = [
          ...recording.selectors.map((step) => `Click: ${step}`),
          ...(recording.keyboard ?? []).map((key) => `Press: ${key}`),
          `Expected: ${expected || recording.expect}`,
          ...(recording.expectedFocus ? [`Expected focus: ${recording.expectedFocus}`] : []),
        ];
        if (!await ctx.ui.confirm("Replay these local browser steps?",
          [url.origin + recording.pathname, ...actions].join("\n"))) return true;
        approvedStory = JSON.stringify(recording);
        argv.push("--story", "-");
      }
      if (command === "evidence") {
        const baseline = await ctx.ui.input("Previous evidence directory (optional)");
        if (baseline === undefined) return true;
        if (baseline) argv.push("--baseline", baseline);
        if (await ctx.ui.confirm("Record a local demo video as well?", url.pathname)) argv.push("--video");
      }
      ctx.ui.notify("Running local browser checks on desktop and mobile.", "info");
      let text: string;
      try {
        const started = run(process.execPath, argv, { cwd: ctx.cwd, timeout: 90_000, maxBuffer: 16_000 });
        started.child.stdin?.on("error", () => { /* CLI failure is reported through the exec result. */ });
        started.child.stdin?.end(approvedStory);
        text = (await started).stdout;
      } catch (error) {
        const failure = error as { stdout?: string; stderr?: string };
        if (!failure.stdout?.trim()) throw new Error(failure.stderr?.trim() || "Browser check did not complete.");
        text = failure.stdout;
      }
      const summary = JSON.parse(text);
      await showReadOnly(ctx.ui, "Browser " + command + (summary.passed ? " passed" : " found issues"), JSON.stringify(summary, null, 2));
      return true;
    }
    // A typo in a mode must not silently run a different operator action
    // (e.g. record ID stpo must not start recording).
    const variant = words[1];
    let usage: string | undefined;
    switch (command) {
      case "pick":
      case "undo-style":
        if (words.length !== 1) usage = command + " ID";
        break;
      case "note":
        if (words.length < 1 || words.length > 2 || (variant !== undefined && variant !== "text" && variant !== "crop")) {
          usage = "note ID [text | crop]";
        }
        break;
      case "record":
        if (words.length < 1 || words.length > 2 || (variant !== undefined && variant !== "stop")) usage = "record ID [stop]";
        break;
      case "style":
        if (words.length < 3) usage = "style ID PROPERTY VALUE";
        break;
    }
    if (usage) throw new Error("Usage: /browser " + usage);
    const pageId = Number(words[0]);
    if (!/^\d+$/.test(words[0] ?? "") || !Number.isSafeInteger(pageId)) throw new Error("Pass the tab ID from /browser pages.");
    const origin = webOrigin(await extract(await call("", { tool: "__target__", args: { pageId } }, AbortSignal.timeout(35_000))));
    if (!origin) throw new Error("Cannot resolve the tab origin. Open an HTTP(S) page first.");
    const evaluate = async (action: string, properties: Record<string, string> = {}) => {
      const result = await call("", { tool: "__workflow__", args: { pageId, origin, action, ...properties } }, AbortSignal.timeout(35_000));
      const text = await extract(result);
      const fenced = /\x60\x60\x60(?:json)?\s*([\s\S]*?)\x60\x60\x60/.exec(text);
      const payload = JSON.parse(fenced?.[1] ?? text);
      if (payload.error) throw new Error(String(payload.error).slice(0, 150));
      return payload;
    };
    if (command === "pick") {
      await evaluate("pick");
      ctx.ui.notify("Click an element or drag a region in Chrome within 30 seconds. Then use /browser note with this tab ID.", "info");
    } else if (command === "note") {
      const target = await evaluate(words[1] === "text" ? "selection" : "target");
      const note = await ctx.ui.input("What should change?");
      if (!note?.trim()) return true;
      let artifact = "";
      if (words[1] === "crop") {
        // The note composer leaves time for a scroll, resize, re-pick or
        // navigation. Check the same document and geometry on both sides of
        // capture before using screenshot pixels.
        const signature = (value: typeof target) => JSON.stringify([
          value.documentEpoch, value.pickRevision, value.selector, value.rect, value.viewport, value.frame,
        ]);
        const expected = signature(target);
        const ensureSameTarget = async () => {
          if (signature(await evaluate("target")) !== expected) {
            throw new Error("The crop target moved or changed. Pick the region again.");
          }
        };
        await ensureSameTarget();
        const shot = await call("", { tool: "take_screenshot", args: { pageId, format: "png" } }, AbortSignal.timeout(35_000));
        await ensureSameTarget();
        const file = shot.details.images?.[0];
        if (!file || !Array.isArray(target.rect) || !Array.isArray(target.viewport) ||
          ![...target.rect, ...target.viewport].every(Number.isFinite)) throw new Error("Could not capture the selected region.");
        const { default: sharp } = await import("sharp");
        const image = sharp(file, { limitInputPixels: 32_000_000 });
        const { width = 0, height = 0 } = await image.metadata();
        const [x, y, w, h] = target.rect;
        const [viewportWidth, viewportHeight] = target.viewport;
        if (!viewportWidth || !viewportHeight || !width || !height) throw new Error("Could not resolve screen dimensions.");
        const left = Math.max(0, Math.floor(x * width / viewportWidth));
        const top = Math.max(0, Math.floor(y * height / viewportHeight));
        const right = Math.min(width, Math.ceil((x + w) * width / viewportWidth));
        const bottom = Math.min(height, Math.ceil((y + h) * height / viewportHeight));
        if (right <= left || bottom <= top) throw new Error("The selected region is outside the viewport.");
        const directory = await mkdtemp(join(tmpdir(), "pi-browser-annotation-"));
        const crop = join(directory, "region.png");
        const bytes = await image.extract({ left, top, width: right - left, height: bottom - top }).resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer();
        await writeFile(crop, bytes, { flag: "wx", mode: 0o600 });
        artifact = "\nLocal screenshot crop: " + crop;
      }
      const { documentEpoch: _epoch, pickRevision: _revision, frame: _frame, ...annotation } = target;
      const draft = "Browser annotation for " + origin + "\n" + JSON.stringify(annotation).slice(0, 800) + artifact + "\n\n" + note.trim();
      if (await showReadOnly(ctx.ui, "Review browser annotation", draft, { acceptLabel: "Use draft" })) ctx.ui.setEditorText(draft);
    } else if (command === "style" || command === "undo-style") {
      localUrl(origin);
      const [property, ...value] = words.slice(1);
      const result = command === "style"
        ? await evaluate("style", { property, value: value.join(" ") })
        : await evaluate("undo");
      await showReadOnly(ctx.ui, "Temporary style preview", JSON.stringify(result, null, 2));
    } else {
      localUrl(origin);
      if (words[1] === "stop") {
        const captured = await evaluate("stop");
        const expect = await ctx.ui.input("Expected visible text when the recording succeeds");
        if (!expect?.trim()) return true;
        const story = validateStory({ ...captured, expect });
        const folder = await mkdtemp(join(tmpdir(), "pi-browser-recording-"));
        await writeFile(join(folder, "story.json"), JSON.stringify(story, null, 2) + "\n", { flag: "wx", mode: 0o600 });
        await writeFile(join(folder, "recorded.spec.ts"), playwrightDraft(story), { flag: "wx", mode: 0o600 });
        await showReadOnly(ctx.ui, "Saved Playwright draft and replay story", folder);
      } else {
        await evaluate("record");
        ctx.ui.notify("Recording clicks in this document for up to 2 minutes. Finish with /browser record " + pageId + " stop.", "info");
      }
    }
  } catch (error) {
    ctx.ui.notify(error instanceof Error ? error.message : "Browser workflow did not complete.", "error");
  }
  return true;
}
