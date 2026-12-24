import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readFileSync, realpathSync } from "node:fs";
import { basename, isAbsolute, join, matchesGlob, normalize, relative, resolve, sep } from "node:path";

type Settings = { extensions?: unknown; permissionGateEnabled?: unknown };
function slash(path: string): string { return path.split(sep).join("/"); }
function canonical(path: string): string {
  try { return realpathSync(path); } catch { return resolve(path); }
}

/** Native Pi selectors: ! excludes discovery, + includes exactly, - wins.
 * Explicit opt-ins (commands/worker tools) may override discovery exclusions
 * but never an exact global - selector. No second activation list. */
export function extensionPolicyDir(agentDir = getAgentDir()): string {
  // Workers may use a different project-local agent directory for their
  // session/agents. The originating global settings file stays authoritative.
  return resolve(process.env.PI_NATIVE_EXTENSION_POLICY_DIR || agentDir);
}
function readSettings(agentDir: string): Settings {
  try {
    const parsed = JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8").replace(/^\uFEFF/, ""));
    if (parsed && typeof parsed === "object") return parsed;
  } catch { /* preserve legacy defaults, particularly the enabled gate */ }
  return {};
}
export function readExtensionPolicy(agentDir = getAgentDir()) {
  const globalDir = extensionPolicyDir(agentDir);
  const settings = readSettings(agentDir);
  const global = globalDir === agentDir ? settings : readSettings(globalDir);
  const selectors = (source: Settings): string[] => Array.isArray(source.extensions)
    ? source.extensions.filter((value): value is string => typeof value === "string") : [];
  function exact(name: string, prefix: string, source: Settings, dir: string) {
    const entry = join("extensions", name, "index.ts");
    return selectors(source).some(selector => {
      if (!selector.startsWith(prefix)) return false;
      const path = selector.slice(1);
      return normalize(path) === entry || (isAbsolute(path) && canonical(path) === canonical(join(dir, entry)));
    });
  }
  function disabled(name: string): boolean {
    if (name === "permission-gate") {
      return global.permissionGateEnabled === false || exact(name, "-", global, globalDir);
    }
    return exact(name, "-", global, globalDir) || exact(name, "-", settings, agentDir);
  }
  function discovered(name: string): boolean {
    if (disabled(name)) return false;
    if (exact(name, "+", settings, agentDir)) return true;
    const rel = slash(join("extensions", name, "index.ts"));
    const abs = slash(join(agentDir, rel));
    return !selectors(settings).some(selector => {
      if (!selector.startsWith("!")) return false;
      const glob = slash(normalize(selector.slice(1)));
      return [rel, basename(rel), abs].some(path => matchesGlob(path, glob));
    });
  }
  function disabledPath(path: string): boolean {
    for (const dir of new Set([agentDir, globalDir])) {
      const base = join(dir, "extensions");
      // Consider lexical paths as well as resolved symlinks.
      for (const rel of [relative(resolve(base), resolve(path)), relative(canonical(base), canonical(path))]) {
        if (!rel || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) continue;
        if (disabled(rel.split(sep)[0])) return true;
      }
    }
    return false;
  }
  return { disabled, discovered, disabledPath };
}

export function extensionDisabled(name: string, agentDir = getAgentDir()): boolean {
  return readExtensionPolicy(agentDir).disabled(name);
}

/** Gate registration even on explicit CLI loads; changes apply on restart. */
export function configuredExtension<T>(name: string, factory: (api: ExtensionAPI) => T) {
  return (api: ExtensionAPI): T | undefined => extensionDisabled(name) ? undefined : factory(api);
}
