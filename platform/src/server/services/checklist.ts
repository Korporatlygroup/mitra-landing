import { businessChecklist, type Checklist, type ChecklistFacts } from '@/lib/guides/checklist';
import type { Db } from './result';

type Loaded = {
  profile: ChecklistFacts['profile'];
  listing: ChecklistFacts['listing'];
  products: { status: string }[];
  rep: { full_name: string | null } | null;
  claims: { status: string }[];
  /** Result of getMatchProfile (null when the member may not answer the assistance questions). */
  govProfile: { ok: boolean; data?: { version: number } } | null;
  customerContacts: number;
};

/** The one place the checklist is built: pages hand over what they already read; only the team counts are fetched here. */
export async function loadChecklist(db: Db, orgId: string, perms: ReadonlySet<string>, base: string, d: Loaded): Promise<Checklist | null> {
  if (!perms.has('business:edit')) return null;
  let activeMembers = 1;
  let pendingInvitations = 0;
  if (perms.has('member:invite')) {
    const [m, i] = await Promise.all([
      db.from('memberships').select('user_id', { count: 'exact', head: true }).eq('org_id', orgId).eq('status', 'active'),
      db.from('invitations').select('id', { count: 'exact', head: true }).eq('org_id', orgId).is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()),
    ]);
    activeMembers = m.count ?? 1;
    pendingInvitations = i.count ?? 0;
  }
  return businessChecklist(
    {
      profile: d.profile,
      listing: d.listing,
      products: d.products.map((p) => p.status),
      representativeName: d.rep?.full_name ?? null,
      claims: d.claims.map((c) => c.status),
      assistanceVersion: d.govProfile?.ok ? (d.govProfile.data?.version ?? 0) : 0,
      customerContacts: d.customerContacts,
      activeMembers,
      pendingInvitations,
    },
    perms,
    base,
    orgId,
  );
}
