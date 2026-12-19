import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { scopedTestRequest } from '../extensions/superbash/scope-cue.ts';

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    if (!scopedTestRequest(event.prompt) || !/\.[cm]?[jt]sx?\b|\b(?:javascript|typescript)\b/i.test(event.prompt) ||
        !event.systemPromptOptions.selectedTools.includes('superbash')) return;
    const rules = event.systemPromptOptions.toolGuidelines.superbash ??= [];
    rules.push('For scoped tests, inspect package scripts for writes outside scope. Run the underlying test command directly when needed.');
  });
}
