/**
 * A stored amount (numeric arrives as a number or a string) printed with thousands separators and two decimals, without
 * floating-point arithmetic: 2600 -> "2,600.00". The one formatter for quotations and agreements.
 */
export function formatAmount(value: string | number): string {
  const [whole = '0', fraction = ''] = String(value).split('.');
  return `${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${fraction.padEnd(2, '0')}`;
}

/** The same amount with its currency: "MYR 2,600.00". */
export const money = (currency: string, value: string | number): string => `${currency} ${formatAmount(value)}`;
