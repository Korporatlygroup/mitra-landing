/**
 * Membership plan constants shared by the pricing page, the landing page copy checks and the billing code (BILLING imports this file).
 * Display amounts only: the amount actually charged is decided server side by billing, never by these constants or the browser.
 * No restrictions or benefit differences are invented: both plans list the same benefits.
 */
export const PLAN_KEYS = ['founding', 'standard'] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export interface PlanDef {
  key: PlanKey;
  /** Amount shown as the headline price, in RM. */
  priceNow: number;
  /** Annual price in RM after beta (founding) or after launch (standard). */
  annualPrice: number;
  /** Founding membership is free during beta; standard is not yet purchasable. */
  availableNow: boolean;
}

export const PLANS: Record<PlanKey, PlanDef> = {
  founding: { key: 'founding', priceNow: 0, annualPrice: 99, availableNow: true },
  standard: { key: 'standard', priceNow: 399, annualPrice: 399, availableNow: false },
};

export const BENEFIT_KEYS = ['profile', 'discover', 'government', 'matching', 'messaging', 'readiness', 'resources'] as const;

export function isPlanKey(v: unknown): v is PlanKey {
  return typeof v === 'string' && (PLAN_KEYS as readonly string[]).includes(v);
}

/** Where billing and the membership settings page live (locale-less). */
export const MEMBERSHIP_SETTINGS_PATH = '/settings/membership';

/** Entitlement as billing reports it. BILLING implements `getMembership(orgId)` in src/server/membership/entitlement.ts with this shape. */
export interface MembershipEntitlement {
  plan: PlanKey | null;
  status: 'none' | 'beta' | 'active' | 'past_due' | 'cancelled';
}

/** Billing-side plan contract (also used by the pricing pages). Prices are display values; billing code maps plans to approved prices server-side. */
export const MEMBERSHIP_PLANS = {
  founding: { key: 'founding', currency: 'MYR', betaAnnual: 0, annual: 99 },
  standard: { key: 'standard', currency: 'MYR', betaAnnual: null, annual: 399 },
} as const;
export type MembershipPlanKey = keyof typeof MEMBERSHIP_PLANS;
