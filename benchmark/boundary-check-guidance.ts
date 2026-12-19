import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Benchmark-only until matched trials establish a benefit.
export function boundaryCheckRequest(prompt: string): boolean {
  return /\b(?:implement|add)\b/i.test(prompt) && /\btests?\b/i.test(prompt);
}

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    if (!boundaryCheckRequest(event.prompt) || !event.systemPromptOptions.selectedTools.includes('superbash')) return;
    const rules = event.systemPromptOptions.toolGuidelines.superbash ??= [];
    rules.push('For new logic, check empty, invalid and boundary inputs against the contract before running the full suite.');
  });
}
