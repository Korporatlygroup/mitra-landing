/** A stored amount (numeric arrives as a number or a string) printed with two decimals, without floating-point arithmetic. */
export function formatAmount(value: string | number): string {
  const [whole, fraction = ''] = String(value).split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}
