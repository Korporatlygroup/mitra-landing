import type { CompletenessInput } from '@/lib/profile-completeness';
import type { OwnerListing } from './directory';
import type { Db } from './result';

/**
 * What a reviewer is allowed to read about each listing, shaped for profileCompleteness(). Read-only; RLS decides what comes back.
 * Reviewers never read the private address or the representative, so those checks are left out (undefined), not reported missing.
 * The saved profile row is readable only once a verification claim has been submitted; until then the listing snapshot is used and the registration
 * check is left out. The document check needs the verification:review permission and is left out without it.
 */
export async function loadCompletenessInputs(db: Db, listings: OwnerListing[], canReadVerification: boolean): Promise<Map<string, CompletenessInput>> {
  const ids = listings.map((l) => l.org_id);
  const out = new Map<string, CompletenessInput>();
  if (ids.length === 0) return out;
  const [profiles, claims] = await Promise.all([
    db.from('business_profiles').select('org_id, business_name, category_id, category_other, state, region, registration_status, ssm_number').in('org_id', ids),
    db.from('verification_claims').select('org_id, status').in('org_id', ids).eq('status', 'approved'),
  ]);
  const rows = new Map((profiles.data ?? []).map((r) => [r.org_id as string, r]));
  const approved = new Map<string, number>();
  for (const c of claims.data ?? []) approved.set(c.org_id as string, (approved.get(c.org_id as string) ?? 0) + 1);
  for (const l of listings) {
    const row = rows.get(l.org_id);
    const snap = l.draft.profile;
    out.set(l.org_id, {
      profile: row ? { ...row, category_ids: snap?.category_ids ?? null } : snap ? { ...snap } : null,
      draft: l.draft,
      approvedDocuments: canReadVerification ? (approved.get(l.org_id) ?? 0) : undefined,
    });
  }
  return out;
}
