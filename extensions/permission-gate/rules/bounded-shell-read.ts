import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** A narrow project-source fallback when a session deliberately has no reader. */
export function boundedShellRead(command: string, cwd: string | undefined): boolean {
  const match = /^head[ \t]+-n[ \t]+([1-9][0-9]?)[ \t]+(?:--[ \t]+)?(?:\.\/)?([A-Za-z0-9_-][A-Za-z0-9_./-]*)[ \t]*$/.exec(command);
  if (!cwd || !match || Number(match[1]) > 80 || match[2].split("/").some(part => !part || part.startsWith("."))) return false;
  try {
    const root = realpathSync(cwd);
    const file = realpathSync(resolve(root, match[2]));
    const path = relative(root, file);
    if (!path || isAbsolute(path) || path.split(sep).some(part => part.startsWith("."))) return false;
    if (file !== resolve(root, match[2])) return false;
    const info = statSync(file);
    return info.isFile() && info.size <= 1024 * 1024;
  } catch {
    return false;
  }
}
