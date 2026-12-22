/** Shared membership contract (also used by the pricing pages). Prices are display values; billing code maps plans to approved prices server-side. */
export const MEMBERSHIP_PLANS = {
  founding: { key: 'founding', currency: 'MYR', betaAnnual: 0, annual: 99 },
  standard: { key: 'standard', currency: 'MYR', betaAnnual: null, annual: 399 },
} as const;
export type MembershipPlanKey = keyof typeof MEMBERSHIP_PLANS;
