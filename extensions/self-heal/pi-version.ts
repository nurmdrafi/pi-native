import { readFileSync, realpathSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";

const PACKAGE = "@earendil-works/pi-coding-agent";

function versionAt(manifest: string): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    return pkg.name === PACKAGE && typeof pkg.version === "string" &&
      /^\d+\.\d+\.\d+(?:[-+.][\w.+-]+)?$/.test(pkg.version) ? pkg.version : undefined;
  } catch { return undefined; }
}

/** Prefer the process's actual launcher over pi-native's potentially stale SDK link. */
export function runningPiVersion(entry = process.argv[1]): string | undefined {
  if (!entry) return;
  try {
    let dir = dirname(realpathSync(entry));
    while (true) {
      const version = versionAt(join(dir, "package.json"));
      if (version) return version;
      const parent = dirname(dir);
      if (parent === dir) return;
      dir = parent;
    }
  } catch { return; }
}

export function linkedPiVersion(): string | undefined {
  try {
    const manifest = findPackageJSON(PACKAGE, import.meta.url);
    return manifest ? versionAt(manifest) : undefined;
  } catch { return; }
}
