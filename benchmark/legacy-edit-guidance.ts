import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    const rules = event.systemPromptOptions.toolGuidelines.pibash;
    if (rules) event.systemPromptOptions.toolGuidelines.pibash = rules.map(rule =>
      rule.startsWith('For small edits, replace exact text')
        ? 'For edits, use a quoted heredoc and check the exact match before writing the target file. Avoid temporary files.' : rule);
  });
}
