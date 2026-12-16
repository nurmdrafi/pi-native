import { applyTax } from './tax.js';

/** Price with 20% VAT, rounded to cents. */
export function withVat(amountEur) {
  return applyTax(amountEur, 0.2);
}

/** Price with 8% sales tax, rounded to cents. */
export function withSalesTax(amountUsd) {
  return applyTax(amountUsd, 0.08);
}
