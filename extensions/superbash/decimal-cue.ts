// Limit the JavaScript guidance to requests that identify a JS or TS target.
export function decimalParsingRequest(prompt: string): boolean {
  const parsing = /\b(?:parse\w*|parsing)\b/i.test(prompt);
  const numeric = /\b(?:number|numeric|decimal|integer|size|amount|bytes?|currency)\w*\b|\bparse(?:Size|Amount|Bytes|Integer|Decimal|Currency)\b/i.test(prompt);
  const javascript = /\.[cm]?[jt]sx?\b|\b(?:javascript|typescript)\b/i.test(prompt);
  return parsing && numeric && javascript;
}

export const DECIMAL_GUIDANCE = 'For decimal parsing, scale with BigInt; check integrality and safe range before converting to Number.';
