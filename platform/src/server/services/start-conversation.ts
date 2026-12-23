import { eligibleBuyerOrgs } from '@/lib/buyer-orgs';
import { getProfile } from './auth';
import { openListingEnquiry } from './directory';
import { createOrg, listMyMemberships } from './orgs';
import type { Db, Result } from './result';

/**
 * "Message business": finds the person's open conversation with this business or starts one, without asking anything first.
 * The database rules are unchanged (open_listing_enquiry): one open conversation per pair of organisations, the business must accept
 * enquiries, a person cannot message their own business, terms must be accepted. A buyer organisation is created on first use when the
 * person has none, exactly as for an enquiry from the profile dialog.
 */
export async function startListingConversation(
  db: Db,
  userId: string,
  slug: string,
  topic: string,
  openingNote: string,
  buyerOrgId?: string,
): Promise<Result<{ id: string; created: boolean }>> {
  const mine = eligibleBuyerOrgs(await listMyMemberships(db, userId));
  let orgId = mine.find((m) => m.org.id === buyerOrgId)?.org.id ?? mine[0]?.org.id;
  if (!orgId) {
    const profile = await getProfile(db, userId);
    const made = await createOrg(db, 'buyer', (profile.display_name || 'My requests').slice(0, 160));
    if (!made.ok) return made;
    orgId = made.data;
  }
  return openListingEnquiry(db, orgId, slug, topic.slice(0, 200), openingNote);
}
