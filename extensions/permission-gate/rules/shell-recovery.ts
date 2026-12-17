/** Find the generated receipt only when it names the runner's recorded file. */
export function shellRecoveryLine(lines: readonly string[], path: string): number {
  const suffix = "Full output: " + path + "]";
  return lines.findLastIndex((line) =>
    line === "[" + suffix ||
    ((line.startsWith("[Showing ") || line.startsWith("… [output capped: ")) &&
      line.endsWith(". " + suffix)),
  );
}
