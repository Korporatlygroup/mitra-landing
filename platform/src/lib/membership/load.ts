import type { MembershipBillingView } from './types';

/**
 * Loads the billing view for an organisation. Not connected yet: returns null, so the page shows its honest empty state.
 * The billing backend replaces this body (must stay server-side and permission-checked).
 */
export async function loadMembershipBilling(orgId: string): Promise<MembershipBillingView | null> {
  void orgId;
  return null;
}
