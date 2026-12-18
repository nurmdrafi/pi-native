/** Classify finalized shell outcomes without storing or returning command text. */
export const isShellTool = (tool: string) => tool === "superbash" || tool === "bash" || tool === "powershell";

export function structuredShellExit(structured: unknown) {
  const code = structured && typeof structured === "object" && "exit_code" in structured
    ? structured.exit_code
    : undefined;
  if (typeof code === "number" && Number.isInteger(code) && code !== 0 && Math.abs(code) <= 99_999) {
    return { kind: "command_exit", exitCode: code };
  }
}

function shellStatusFromTail(tail: string) {
  const exit = /(?:^|\n)Command exited with code (-?\d{1,5})$/.exec(tail);
  if (exit && Number(exit[1]) !== 0) return { kind: "command_exit", exitCode: Number(exit[1]) };
  if (/(?:^|\n)Command timed out after [^\n]+$/.test(tail)) return { kind: "timeout" };
  if (/(?:^|\n)Command aborted$/.test(tail)) return { kind: "aborted" };
}

/** The runner body comes first. The gate may add a separate notice, or
 * append a single phase/loop notice inside a native compressed body. */
export function shellStatusFromResult(content: readonly unknown[], details: unknown) {
  for (const block of content) {
    if (!block || typeof block !== "object" || !("type" in block) || block.type !== "text"
      || !("text" in block) || typeof block.text !== "string" || !block.text) continue;
    const tail = block.text.slice(-512).trimEnd();
    const compressed = details && typeof details === "object" && "compression" in details && details.compression;
    const receipt = compressed
      ? tail.replace(/\n(?:Phase \(PH1\)|Loop Guard \(LG1\)):[^\n]+$/, "")
      : tail;
    return shellStatusFromTail(receipt);
  }
}

/** Only a direct grep/rg with no output is a known exit-1 no-match.
 * Leave compound commands, shell syntax and any stderr/output actionable. */
export function isQuietSearchMiss(command: string, text: string, exitCode?: number) {
  return exitCode === 1
    && /^(?:rg|grep)[ \t]+[^\n\r;|&<>`$()\\]+$/.test(command.trim())
    && text.trim() === "Command exited with code 1";
}
