import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Benchmark-only guidance. No tool or permission behavior changes.
export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', (event) => {
    if (!event.systemPromptOptions.selectedTools.includes('pibash')) return;
    const rules = event.systemPromptOptions.toolGuidelines.pibash ??= [];
    rules.push('After editing, run the relevant tests before finishing when available. Report any checks you could not run.');
  });
}
