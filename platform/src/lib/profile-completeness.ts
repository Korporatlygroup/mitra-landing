/**
 * Business profile completeness for administrators (listing review queue and review page).
 *
 * One pure function. The checks and thresholds are the ones the owner's Business details page already uses
 * (src/app/[locale]/orgs/[id]/business/360/page.tsx), so an admin and the owner see the same requirements: no new rules, and the
 * owner-side readiness calculation is untouched. The result is information only. It never approves, rejects or changes a status;
 * a listing is still published only by an administrator's decision.
 *
 * A check whose input is `undefined` cannot be seen by the reviewer (for example the private address, which reviewers must not
 * read) and is left out, not reported as missing.
 */

export type CompletenessKey = 'name' | 'category' | 'registration' | 'location' | 'address' | 'representative' | 'description' | 'links' | 'services' | 'documents';

export interface CompletenessInput {
  /** Saved business profile (or the snapshot inside the submitted listing). */
  profile?: {
    business_name?: string | null;
    category_id?: string | null;
    category_ids?: string[] | null;
    category_other?: string | null;
    state?: string | null;
    region?: string | null;
    registration_status?: string | null;
    ssm_number?: string | null;
  } | null;
  /** Submitted listing content. */
  draft?: {
    headline?: string | null;
    description?: string | null;
    links?: Record<string, string | null> | null;
    services?: unknown[] | null;
  } | null;
  /** Private address was entered. `undefined` when the reader may not see it. */
  hasAddress?: boolean;
  /** An authorised representative is named. `undefined` when the reader may not see it. */
  hasRepresentative?: boolean;
  /** Number of required documents (verification claims) already approved by reviewers. `undefined` when unknown. */
  approvedDocuments?: number;
}

export interface Completeness {
  complete: boolean;
  /** Keys of the unmet requirements, in a stable order. */
  missing: CompletenessKey[];
  checks: { key: CompletenessKey; ok: boolean }[];
  done: number;
  total: number;
}

export function profileCompleteness(input: CompletenessInput | null | undefined): Completeness {
  const p = input?.profile ?? null;
  const d = input?.draft ?? null;
  const links = Object.values(d?.links ?? {}).filter(Boolean);
  const checks: { key: CompletenessKey; ok: boolean }[] = [
    { key: 'name', ok: Boolean(p?.business_name?.trim()) },
    { key: 'category', ok: Boolean(p?.category_id || (p?.category_ids?.length ?? 0) > 0 || p?.category_other?.trim()) },
  ];
  // Registration: an unregistered business is complete as is; a registered one needs its SSM number (as on Business details).
  // Left out when the reader only has the listing snapshot, which does not carry the registration status.
  if (typeof p?.registration_status === 'string') checks.push({ key: 'registration', ok: p.registration_status === 'unregistered' || Boolean(p.ssm_number) });
  checks.push({ key: 'location', ok: Boolean(p?.state || p?.region) });
  if (input?.hasAddress !== undefined) checks.push({ key: 'address', ok: input.hasAddress });
  if (input?.hasRepresentative !== undefined) checks.push({ key: 'representative', ok: input.hasRepresentative });
  checks.push(
    { key: 'description', ok: (d?.description?.length ?? 0) >= 30 && (d?.headline?.length ?? 0) >= 10 },
    { key: 'links', ok: links.length > 0 },
    { key: 'services', ok: (d?.services?.length ?? 0) > 0 },
  );
  if (input?.approvedDocuments !== undefined) checks.push({ key: 'documents', ok: input.approvedDocuments > 0 });
  const missing = checks.filter((c) => !c.ok).map((c) => c.key);
  return { complete: missing.length === 0, missing, checks, done: checks.length - missing.length, total: checks.length };
}
