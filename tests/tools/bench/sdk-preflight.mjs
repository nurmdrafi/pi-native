import { existsSync } from "node:fs";
import { join } from "node:path";

// Benchmarks must never replace a user's SDK installation to make a run pass.
export function requirePiSdk(packagePath) {
  if (!existsSync(join(packagePath, "package.json"))) {
    throw new Error("Pi SDK unavailable. Run the project's dependency setup or npm run link-pi first.");
  }
}
