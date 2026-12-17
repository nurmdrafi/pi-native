export function runWorkflow(
  argv: string[],
  options?: { cwd?: string; sessionFile?: string; interactive?: boolean },
): Promise<{ code: number; output: string }>;
