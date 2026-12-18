import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Experimental variant. Only remove generic tips owned by the pibash wrapper.
export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', (event) => {
    const rules = event.systemPromptOptions.toolGuidelines.pibash;
    if (!rules) return;
    event.systemPromptOptions.toolGuidelines.pibash = rules.filter(rule =>
      !rule.startsWith('Paths: fd. Matches:') && !rule.startsWith('Review: git diff --stat'));
  });
}
