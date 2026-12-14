export const rexBlock = (n: number): string => `block:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const rexSession = (n: number): string => rexBlock(n).replace("block:", "session:");

export function missingBlock(id: string, command = "block"): Error {
  const stderr = `Error: block target "${id}" not found: session scope: no open block has ID "${id}"`;
  return Object.assign(new Error(`Command failed: rex ${command}\n${stderr}`), { code: 3, stderr });
}

export function rexOffline(command = "block"): Error {
  const stderr = "Error: could not connect to Rex server";
  return Object.assign(new Error(`Command failed: rex ${command}\n${stderr}`), { code: 1, stderr });
}

export function fakeRex(opts: { failLaunchFrom?: number; launchError?: Error } = {}) {
  const calls: string[][] = [];
  let launched = 0;
  const runner = (args: string[]): string => {
    calls.push(args);
    if (args[0] === "new" || args[0] === "split") {
      if (opts.failLaunchFrom !== undefined && launched >= opts.failLaunchFrom) {
        throw opts.launchError ?? rexOffline(args[0]);
      }
      const n = 100 + launched++;
      return JSON.stringify(args[0] === "new" ? {
        session_id: rexSession(n), initial_windows: [{ block_ids: [rexBlock(n)] }],
      } : { anchor_id: args[args.indexOf("-b") + 1], block_ids: [rexBlock(n)] });
    }
    if (args[0] === "block" && args[1] === "call") return '{"last_exit":null}';
    if (args[0] === "block" && args[1] === "ls") return '{"blocks":[]}';
    return "";
  };
  return { runner, calls, launched: () => launched, of: (cmd: string) => calls.filter((args) => args[0] === cmd) };
}
