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

// A recommendation to the model, never a dispatch or a permission grant.
export function suggestWorkflow(text: string): string | undefined {
  if (text.length > 320 || /[\r\n<>\x60\p{Cf}]/u.test(text)) return;
  const prompt = text.trim().toLowerCase();
  if (!prompt || /^[!/@]/u.test(prompt) ||
      /\b(?:do not|don['’]t|never|avoid|without)\s+(?:using|use|running|run)\s+(?:a |the )?workflows?\b/u.test(prompt)) return;
  const options: string[] = [];
  const wantsCounts = /\b(?:counts?|number of|how many)\b/u.test(prompt);
  if (wantsCounts && (/\bworking[- ]tree\b/u.test(prompt) ||
      /\bstaged\b/u.test(prompt) && /\bunstaged\b/u.test(prompt) && /\buntracked\b/u.test(prompt))) {
    options.push("review summary");
  }
  if (/\b(?:staged|index)\b/u.test(prompt) && !/\bunstaged\b/u.test(prompt) &&
      /\b(?:trailing whitespace|whitespace (?:problems?|errors?|check))\b/u.test(prompt)) {
    options.push("check staged-whitespace");
  }
  if (/\b(?:manifest|frontmatter|structure|structural|layout)\b/u.test(prompt) &&
      /\b(?:validate|check|meet|valid)\b/u.test(prompt)) {
    const skill = /(?:\blocal skill +([a-z0-9]+(?:-[a-z0-9]+)*)|\b([a-z0-9]+(?:-[a-z0-9]+)*) +skill\b)/u.exec(prompt);
    const name = skill?.[1] ?? skill?.[2];
    if (name && name.includes("-") && name.length <= 64) options.push("check skill " + name);
  }
  return options.length === 1 ? options[0] : undefined;
}
