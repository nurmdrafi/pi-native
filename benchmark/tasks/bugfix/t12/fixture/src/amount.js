export function parseAmount(text) {
  const cents = Math.round(Number(text) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError('Invalid amount');
  return cents;
}
