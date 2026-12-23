import HomeFeed, { type HomeAuthor } from './HomeFeed';
import { loadFollowsAction } from './feed-actions';
import type { PostBusiness } from '@/lib/posts';
import { getOwnerListing } from '@/server/services/directory';
import { draftMedia, ownerMedia } from '@/server/services/listing-media';
import { getRolePermissions, listMyMemberships } from '@/server/services/orgs';
import { getPostFeed, getPostSocial } from '@/server/services/posts';
import type { Db } from '@/server/services/result';
import type { Workspace } from '@/server/workspace';

/** Who the composer posts as: the current business, else the first one. The same permissions as the My Posts page; the database enforces them. */
async function loadAuthor(db: Db, ws: Workspace): Promise<HomeAuthor | null> {
  const orgId = ws.org?.type === 'business' ? ws.org.id : ws.orgs.find((o) => o.type === 'business')?.id;
  if (!orgId) return null;
  const mine = (await listMyMemberships(db, ws.user.id)).find((m) => m.org.id === orgId);
  if (!mine) return null;
  const perms = await getRolePermissions(db, mine.role);
  if (!perms.has('business:edit')) return null;
  const [listing, media, claims] = await Promise.all([
    getOwnerListing(db, orgId),
    ownerMedia(db, orgId),
    db.from('verification_claims').select('status').eq('org_id', orgId).eq('status', 'approved').limit(1),
  ]);
  const live = media.find((m) => m.kind === 'logo' && m.state === 'live')?.id;
  const business: PostBusiness = {
    slug: listing?.slug ?? null,
    name: listing?.live_name ?? listing?.draft.profile?.business_name ?? mine.org.name,
    logo_id: live ?? draftMedia(media).logo ?? null,
    verified: Boolean(claims.data?.length),
  };
  return { orgId, business, canPublish: perms.has('listing:publish') };
}

/** The first page of the community feed, read on the server so Home arrives with posts. */
export default async function FeedSection({ db, ws }: { db: Db; ws: Workspace }) {
  const [author, feed] = await Promise.all([loadAuthor(db, ws).catch(() => null), getPostFeed(db, 'latest', 10, 0)]);
  const items = feed.ok ? feed.data : null;
  const slugs = (items ?? []).flatMap((i) => (i.business.slug ? [i.business.slug] : []));
  const [social, follows] = await Promise.all([getPostSocial(db, (items ?? []).map((i) => i.post.id)), loadFollowsAction(slugs)]);
  return (
    <HomeFeed
      author={author}
      hasBusiness={ws.orgs.some((o) => o.type === 'business')}
      initial={items ? { items, social: social.ok ? social.data : {}, follows } : null}
    />
  );
}
