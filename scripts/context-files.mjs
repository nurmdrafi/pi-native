// Inventory Pi's default instruction files without printing their contents.
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { getAgentDir, loadProjectContextFiles } from "@earendil-works/pi-coding-agent";

export function contextInventory({ cwd, agentDir }) {
  // Reject a mistyped directory instead of silently walking its ancestors.
  const workingDirectory = resolve(cwd);
  const agentDirectory = resolve(agentDir);
  for (const dir of [workingDirectory, agentDirectory]) {
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error("Both --cwd and --agent-dir must name existing directories.");
    }
  }
  const files = loadProjectContextFiles({ cwd: workingDirectory, agentDir: agentDirectory })
    .map(({ path, content }) => ({ path, loadedBytes: Buffer.byteLength(content) }));
  return {
    cwd: workingDirectory,
    files,
    totalLoadedBytes: files.reduce((total, file) => total + file.loadedBytes, 0),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      cwd: { type: "string" }, "agent-dir": { type: "string" }, help: { type: "boolean" },
    } });
    if (values.help) {
      console.log("Usage: node scripts/context-files.mjs [--cwd PROJECT_DIR] [--agent-dir AGENT_DIR]");
    } else {
      console.log(JSON.stringify(contextInventory({
        cwd: values.cwd ?? process.cwd(), agentDir: values["agent-dir"] ?? getAgentDir(),
      }), null, 2));
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Context discovery failed.");
    process.exitCode = 1;
  }
}
