import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import PostsView from '@/components/workspace/PostsView';
import { pageTitle } from '@/lib/metadata';
import type { PostBusiness } from '@/lib/posts';
import { requireBusinessContext } from '@/server/business-context';
import { getOwnerListing } from '@/server/services/directory';
import { draftMedia, ownerMedia } from '@/server/services/listing-media';
import { listOrgPosts } from '@/server/services/posts';
import './owner.css';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'posts.title');
}

export default async function MyPostsPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requireBusinessContext(locale, id, '/posts');
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale });
  const [list, listing, media, claims] = await Promise.all([
    listOrgPosts(db, id),
    getOwnerListing(db, id),
    ownerMedia(db, id),
    db.from('verification_claims').select('status').eq('org_id', id).eq('status', 'approved').limit(1),
  ]);
  if (!list.ok) {
    return (
      <p className="message message-error" role="alert">
        {t(`errors.${list.errorKey}`)}
      </p>
    );
  }
  const live = media.find((m) => m.kind === 'logo' && m.state === 'live')?.id;
  const business: PostBusiness = {
    slug: listing?.slug ?? null,
    name: listing?.live_name ?? listing?.draft.profile?.business_name ?? ctx.org.name,
    logo_id: live ?? draftMedia(media).logo ?? null,
    verified: Boolean(claims.data?.length),
  };
  return (
    <div className="wide bp-page">
      <Suspense fallback={null}>
        <PostsView orgId={id} posts={list.data.posts} business={business} isPublic={list.data.business_public} canEdit={ctx.canEdit} canPublish={ctx.perms.has('listing:publish')} />
      </Suspense>
    </div>
  );
}
