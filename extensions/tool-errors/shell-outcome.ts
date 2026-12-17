/** Classify finalized shell outcomes without storing or returning command text. */
export const isShellTool = (tool: string) => tool === "pibash" || tool === "bash" || tool === "powershell";

export function structuredShellExit(structured: unknown) {
  const code = structured && typeof structured === "object" && "exit_code" in structured
    ? structured.exit_code
    : undefined;
  if (typeof code === "number" && Number.isInteger(code) && code !== 0 && Math.abs(code) <= 99_999) {
    return { kind: "command_exit", exitCode: code };
  }
}

export function shellStatusFromTail(tail: string) {
  const exit = /(?:^|\n)Command exited with code (-?\d{1,5})$/.exec(tail);
  if (exit && Number(exit[1]) !== 0) return { kind: "command_exit", exitCode: Number(exit[1]) };
  if (/(?:^|\n)Command timed out after [^\n]+$/.test(tail)) return { kind: "timeout" };
  if (/(?:^|\n)Command aborted$/.test(tail)) return { kind: "aborted" };
}

/** Only a direct grep/rg with no output is a known exit-1 no-match.
 * Leave compound commands, shell syntax and any stderr/output actionable. */
export function isQuietSearchMiss(command: string, text: string, exitCode?: number) {
  return exitCode === 1
    && /^(?:rg|grep)[ \t]+[^\n\r;|&<>`$()\\]+$/.test(command.trim())
    && text.trim() === "Command exited with code 1";
}
