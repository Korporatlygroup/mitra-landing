import { MEMBERSHIP_SETTINGS_PATH, isPlanKey, type PlanKey } from '@/lib/membership/plans';

/**
 * Starts a membership for the signed-in person. Thin interface: BILLING implements the real thing (RM0 beta enrolment under the existing
 * cohort approval, Stripe sandbox later). Today it only validates the plan and says where to go; it grants no entitlement, takes no
 * payment and never bypasses business verification or admin approval.
 */
export async function startMembership(planKey: string): Promise<{ ok: true; plan: PlanKey; next: string } | { ok: false }> {
  if (!isPlanKey(planKey)) return { ok: false };
  return { ok: true, plan: planKey, next: `${MEMBERSHIP_SETTINGS_PATH}?plan=${planKey}` };
}
