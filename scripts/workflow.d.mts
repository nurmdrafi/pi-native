export function runWorkflow(
  argv: string[],
  options?: { cwd?: string; sessionFile?: string; interactive?: boolean },
): Promise<{ code: number; output: string }>;
export function agentWorkflowGroups(): string[];
export function isAgentWorkflow(group: string, args: string[]): boolean;
