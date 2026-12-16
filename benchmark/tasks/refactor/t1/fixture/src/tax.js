export function applyTax(amount, rate) {
  const taxed = amount * (1 + rate);
  return Math.round(taxed * 100) / 100;
}
