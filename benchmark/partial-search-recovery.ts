import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function (pi: ExtensionAPI): void {
  pi.on('tool_result', event => {
    const command = event.input.command;
    const result = event.structuredContent;
    if (event.toolName !== 'pibash' || !event.isError || typeof command !== 'string' ||
        !/(?:&&|;)\s*rg\s/.test(command) || !result || typeof result !== 'object' ||
        !('exit_code' in result) || result.exit_code !== 2 ||
        !event.content.some(part => part.type === 'text' &&
          /\S[\s\S]*\nCommand exited with code 2$/.test(part.text))) return;
    return {
      content: [...event.content, { type: 'text',
        text: 'Earlier reads may still be usable. If needed, search existing paths and continue the authorized task.' }],
      structuredContent: result,
    };
  });
}
