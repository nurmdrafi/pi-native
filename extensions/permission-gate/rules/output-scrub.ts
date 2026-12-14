import { BASH_CAP_BYTES, BASH_CAP_LINES } from "../bounds.gen.ts";
import { spillResult } from "./bash-cap.ts";

/** ESC [ … letter, plus OSC sequences and common one-shot codes. */
const ANSI_RE =
  /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]|\r/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "");
}

/** Only recognize direct producers. Pipelines, substitutions, and compound
 * commands can emit arbitrary text, even when they contain a known tool. */
function outputProducer(command: unknown): "build" | "test" | undefined {
  if (typeof command !== "string" || /[\n\r;&|<>`$]/.test(command)) return;
  const line = command.trim();
  if (/^(?:(?:cargo|go|bun|deno) test|node --test|(?:npx |bunx )?(?:vitest|jest)|pytest)(?:\s|$)/.test(line)) return "test";
  if (/^(?:(?:cargo (?:build|check|clippy)|go build)|(?:npx |bunx )?tsc|rustc|gcc|g\+\+|clang(?:\+\+)?)(?:\s|$)/.test(line)) return "build";
}

const PASS_RE = /^\s*(?:[✓✔]|PASS)(?=\s|$)|^ok\s+\S|^test .+ \.\.\. ok\s*$/;
const DIAGNOSTIC_RE = /^(?:\s*(?:fatal error|error(?:\[[\w-]+\])?|warning(?:\[[\w-]+\])?):|.*?(?::\d+(?::\d+)?|\(\d+,\d+\))\s*:\s*(?:fatal error|error|warning)(?:\s+\w+)?\s*:)/i;
// Keep compiler excerpts and locations next to their diagnostics.
const BUILD_CONTEXT_RE = /^\s*(?:-->|\d*\s*\||[~^]+\s*$|(?:note|help):)/;

function aggregateTests(full: string): string | undefined {
  const lines = full.split("\n");
  if (lines.length < 12) return;
  const kept = lines.filter((line) => !PASS_RE.test(line));
  const pass = lines.length - kept.length;
  if (pass * 2 < lines.length) return;
  return [`[tests: ${pass} passing line(s) elided]`, ...kept].join("\n");
}

function filterBuild(full: string): string | undefined {
  const lines = full.split("\n");
  if (lines.length < 30 || !lines.some((line) => DIAGNOSTIC_RE.test(line))) return;
  const kept: string[] = [];
  let gap = -1;
  let omitted = 0;
  for (const [i, line] of lines.entries()) {
    if (i < 3 || i >= lines.length - 3 || DIAGNOSTIC_RE.test(line) || BUILD_CONTEXT_RE.test(line)) {
      kept.push(line);
    } else {
      if (gap === -1) gap = kept.length;
      omitted++;
    }
  }
  if (!omitted) return;
  kept.splice(gap, 0, `[build: ${omitted} line(s) elided]`);
  return kept.join("\n");
}

type TextBlock = { type: "text"; text: string };

/** ANSI cleanup is independent. Only elide a single text block if its exact
 * pre-scrub text is recoverable and the pointer fits without another cap. */
export function scrubBashText(blocks: unknown[], command: unknown): void {
  const textBlocks = blocks.flatMap((block, i) => {
    const b = block as Partial<TextBlock> | null;
    return b?.type === "text" && typeof b.text === "string" ? [{ i, original: b.text }] : [];
  });
  for (const { i, original } of textBlocks) {
    const clean = stripAnsi(original);
    let preview = clean;
    if (textBlocks.length === 1) {
      const producer = outputProducer(command);
      const compact = producer === "test" ? aggregateTests(clean) : producer === "build" ? filterBuild(clean) : undefined;
      if (compact !== undefined) {
        const exit = /\n\nCommand exited with code -?\d+$/.exec(compact);
        const offset = exit?.index ?? compact.replace(/\n+$/, "").length;
        const render = (path: string) => `${compact.slice(0, offset)}\n[Full output before scrub: ${path}]${exit?.[0] ?? ""}`;
        const path = spillResult(original, (path) => {
          const candidate = render(path);
          return Buffer.byteLength(candidate) < Buffer.byteLength(clean)
            && Buffer.byteLength(candidate) <= BASH_CAP_BYTES
            && candidate.split("\n").length <= BASH_CAP_LINES;
        });
        if (path) preview = render(path);
      }
    }
    if (preview !== original) blocks[i] = { ...(blocks[i] as TextBlock), text: preview };
  }
}
