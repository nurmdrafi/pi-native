// A shell sequence can mask a failed Node test runner with a later exit 0.
export function maskedNodeTestReceipt(text: string, exitCode: number): string | undefined {
  if (exitCode !== 0) return;
  const spec = /(?:^|\n)ℹ fail [1-9]\d*(?:\n|$)/.test(text) && /(?:^|\n)✖ failing tests:/.test(text);
  const tap = /(?:^|\n)# fail [1-9]\d*(?:\n|$)/.test(text) && /(?:^|\n)not ok \d+\b/.test(text);
  if (spec || tap) return 'Node tests reported failures despite shell exit 0. Check the failures and rerun the tests after fixing them.';
}
