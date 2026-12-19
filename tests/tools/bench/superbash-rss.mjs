// macOS time -l reports bytes, while GNU time -v reports KiB.
export function parseTimeMaxRss(stderr, platform) {
  const line = stderr.split("\n").find((entry) => /maximum resident set size/i.test(entry));
  if (!line) return undefined;
  const match = platform === "darwin"
    ? line.match(/^\s*(\d+)\s+maximum resident set size/i)
    : line.match(/maximum resident set size[^:]*:\s*(\d+)/i);
  if (!match) return undefined;
  const value = Number(match[1]);
  if (!Number.isSafeInteger(value)) return undefined;
  return value / (platform === "darwin" ? 1024 * 1024 : 1024);
}
