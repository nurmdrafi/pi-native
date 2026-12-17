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
  const skill = /^(?:check|validate) (?:the )?local skill ([a-z0-9]+(?:-[a-z0-9]+)*)$/u.exec(normalized);
  if (skill && skill[1].length <= 64) return ["check", "skill", skill[1]];
}
