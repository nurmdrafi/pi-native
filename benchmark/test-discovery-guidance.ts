import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Compare test discovery wording using the same shell and tool schema.
export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    const rules = event.systemPromptOptions.toolGuidelines.superbash;
    if (!rules || !event.systemPromptOptions.selectedTools.includes('superbash')) return;
    const index = rules.findIndex(rule => rule.startsWith('For edits, read relevant source'));
    if (index >= 0) rules[index] = "For edits, read source and tests together. Find tests with rg --files -g '*test*' -g '*spec*'. Check and run tests after edits.";
  });
}
