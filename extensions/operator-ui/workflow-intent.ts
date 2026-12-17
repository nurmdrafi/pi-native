// Deliberately narrow operator aliases, not general intent classification.
// Every accepted request is a single read-only command with fixed arguments.
export function matchLocalWorkflow(text: string): string[] | undefined {
  if (text.length > 160 || /[\r\n\p{Cf}]/u.test(text)) return;
  const normalized = text.trim().toLowerCase().replace(/^please +/, "").replace(/[.?!]$/, "").replace(/ +/g, " ");
  if (/^(?:count (?:the )?changed files|how many files (?:have )?changed|show (?:the )?working tree counts)$/u.test(normalized)) {
    return ["review", "summary"];
  }
  if (/^(?:list|show) (?:the )?local workflows$/u.test(normalized)) return ["catalog"];
  if (/^show (?:the )?workflow coverage$/u.test(normalized)) return ["coverage"];
  if (/^(?:check (?:the )?staged (?:patch|changes) for machine-specific (?:home )?paths|check staged portability)$/u.test(normalized)) {
    return ["check", "staged-portable"];
  }
  if (/^(?:check|verify) (?:the )?pi-native instruction links$/u.test(normalized)) {
    return ["check", "instruction-links"];
  }
  if (/^(?:show (?:the )?token usage for this session|how many tokens (?:has this session used|have i used in this session))$/u.test(normalized)) {
    return ["session", "current", "totals"];
  }
  const skill = /^(?:check|validate) (?:the )?local skill ([a-z0-9]+(?:-[a-z0-9]+)*)$/u.exec(normalized);
  if (skill && skill[1].length <= 64) return ["check", "skill", skill[1]];
}
