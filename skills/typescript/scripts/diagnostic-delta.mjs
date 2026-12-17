// Compare complete tsc --pretty false logs. Output counts only.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

async function headers(path, status) {
  const groups = new Map();
  let total = 0;
  const input = createReadStream(path, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    if (/^(?:\[(?:\.\.\. omitted|Full output:|Output omitted;|Showing (?:lines|last))|… \[output capped:)/.test(line))
      throw new Error("clipped log");
    const match = /^(.*)\(\d+,\d+\): error TS(\d+): (.+)$/.exec(line);
    // Global diagnostics (for example invalid compiler configuration) do
    // not belong in a source-migration baseline.
    if (/^error TS\d+:/.test(line)) throw new Error("global compiler diagnostic");
    if (!match || !match[1]) continue;
    const [, file, code, message] = match;
    const key = JSON.stringify([file.replaceAll("\\", "/"), code, message.trim()]);
    groups.set(key, { code, count: (groups.get(key)?.count ?? 0) + 1 });
    total++;
  }
  if ((status === 0) !== (total === 0)) throw new Error("status does not match source diagnostics");
  return { groups, total };
}

function difference(a, b) {
  const byCode = {};
  for (const [key, { code, count }] of a) {
    const delta = count - (b.get(key)?.count ?? 0);
    if (delta > 0) byCode["TS" + code] = (byCode["TS" + code] ?? 0) + delta;
  }
  return byCode;
}

export async function diagnosticDelta(beforeFile, beforeExit, afterFile, afterExit) {
  const statuses = [beforeExit, afterExit].map(value => {
    if (!/^[012]$/.test(String(value))) throw new Error("invalid exit status");
    return Number(value);
  });
  const before = await headers(beforeFile, statuses[0]);
  const after = await headers(afterFile, statuses[1]);
  return {
    before: before.total, after: after.total,
    introduced: difference(after.groups, before.groups),
    resolved: difference(before.groups, after.groups),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 6) throw new Error("invalid arguments");
    console.log(JSON.stringify(await diagnosticDelta(...process.argv.slice(2)), null, 2));
  } catch {
    console.error("Not comparable. Supply two complete plain TypeScript logs and their exit codes, in before/after order.");
    process.exitCode = 2;
  }
}
