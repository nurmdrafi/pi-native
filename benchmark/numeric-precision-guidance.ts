import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Experimental until matched runs show a benefit on numeric parsing tasks.
export function numericParsingRequest(prompt: string): boolean {
  return /\b(?:parse\w*|parsing)\b/i.test(prompt) &&
    /\b(?:number|numeric|decimal|integer|size|amount|bytes?|currency)\w*\b|\bparse(?:Size|Amount|Bytes|Integer|Decimal|Currency)\b/i.test(prompt);
}

export default function (pi: ExtensionAPI): void {
  pi.on('before_agent_start', event => {
    if (!numericParsingRequest(event.prompt) || !event.systemPromptOptions.selectedTools.includes('superbash')) return;
    const rules = event.systemPromptOptions.toolGuidelines.superbash ??= [];
    rules.push('When parsing numeric text, validate exact values and safe integer bounds before converting to Number.');
  });
}
