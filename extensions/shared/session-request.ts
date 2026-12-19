import type { BeforeAgentStartEvent } from "@earendil-works/pi-coding-agent";

/** Reveal session-history tools only for requests that mention session history. */
export function isSessionRequest(event: BeforeAgentStartEvent): boolean {
  const request = event.messageType === "user" ? event.prompt
    : event.message?.customType === "freehand-goal-continuation"
      ? typeof event.message.content === "string" ? event.message.content
        : event.message.content.filter(part => part.type === "text").map(part => part.text).join("\n")
      : "";
  return /(?:^\s*\/?|\b(?:use|run|invoke|call|enable)\s+(?:the\s+)?)pidx\b|\b(?:previous|prior|past|last|earlier|recent)\s+(?:\w+\s+){0,2}(?:sessions?|conversations?|chats?)\b|\b(?:session|sessions|conversation|chat)[ -]+(?:history|usage|cost|tokens?|lifecycle|audit)\b/i.test(request);
}
