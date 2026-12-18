import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Experimental, advisory only. Shell syntax cannot prove a file was changed.
export function likelyEdit(command: string): boolean {
  return /(?:^|[;&|\n])\s*(?:cat\s+>[^>]|(?:sed|perl)\s+-[^\s]*i\b|(?:python3?|node)\s+-(?:\s|<))/.test(command);
}

export default function (pi: ExtensionAPI): void {
  pi.on('tool_result', event => {
    if (event.toolName !== 'pibash' || event.isError ||
        typeof event.input.command !== 'string' || event.input.action === 'status' ||
        event.input.action === 'cancel' || !likelyEdit(event.input.command)) return;
    if (event.content.some(block => block.type !== 'text')) return;
    return {
      content: [...event.content, { type: 'text', text: 'If files changed, run the relevant tests before finishing.' }],
      structuredContent: event.structuredContent,
    };
  });
}
