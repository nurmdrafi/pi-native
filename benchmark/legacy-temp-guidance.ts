import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    const rules = event.systemPromptOptions.toolGuidelines.pibash;
    if (rules) event.systemPromptOptions.toolGuidelines.pibash = rules.map(rule =>
      rule.startsWith('For edits, use a quoted heredoc') ? rule.replace('Avoid temporary files.', 'Avoid temporary scripts.') : rule);
  });
}
