import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { numericParsingRequest } from './numeric-precision-guidance.ts';

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    if (!numericParsingRequest(event.prompt) || !event.systemPromptOptions.selectedTools.includes('superbash')) return;
    const rules = event.systemPromptOptions.toolGuidelines.superbash ??= [];
    rules.push('For decimal parsing, scale with BigInt; check integrality and safe range before converting to Number.');
  });
}
