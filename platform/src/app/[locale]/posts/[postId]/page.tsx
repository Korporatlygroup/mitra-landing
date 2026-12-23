import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import PostCard from '@/components/posts/PostCard';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { hreflangLanguages } from '@/lib/alternates';
import { siteOrigin } from '@/lib/insights';
import { EMPTY_SOCIAL } from '@/lib/posts';
import { uuidSchema } from '@/lib/schemas';
import { getListing } from '@/server/services/directory';
import { getPostSocial, getPublicPost } from '@/server/services/posts';
import { getOptionalUser } from '@/server/session';

type Params = Promise<{ locale: string; postId: string }>;

async function load(postId: string) {
  if (!uuidSchema.safeParse(postId).success) return null;
  const { supabase, user } = await getOptionalUser();
  if (!supabase) return null;
  const r = await getPublicPost(supabase, postId);
  return r.ok ? { supabase, user, ...r.data } : null;
}

export async function generateMetadata({ params }: { params: Params }) {
  const { locale, postId } = await params;
  const t = await getTranslations({ locale, namespace: 'postsView' });
  const found = await load(postId);
  if (!found) return { title: t('updates'), robots: { index: false } };
  const title = t('postBy', { name: found.business.name ?? '' });
  const description = found.post.body.replace(/\s+/g, ' ').slice(0, 160) || title;
  const url = `${siteOrigin()}/${locale}/posts/${postId}`;
  return { title, description, alternates: { canonical: url, languages: hreflangLanguages(`/posts/${postId}`) }, openGraph: { type: 'article', url, title, description } };
}

/** One published post, at the address that Share sends. */
export default async function PostPage({ params }: { params: Params }) {
  const { locale, postId } = await params;
  const found = await load(postId);
  if (!found) notFound();
  const { supabase, user, business, post } = found;
  const t = await getTranslations({ locale, namespace: 'postsView' });
  const listing = business.slug ? await getListing(supabase, business.slug) : null;
  const name = business.name ?? '';
  const social = await getPostSocial(supabase, [post.id]);

  return (
    <div className="wide" style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
      {business.slug ? (
        <Link href={`/directory/${business.slug}`} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} data-testid="post-back">
          <Icon name="back" size={16} stroke={2.2} />
          {t('back', { name })}
        </Link>
      ) : null}
      <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t('postBy', { name })}</h1>
      <PostCard
        post={post}
        business={business}
        locale={locale}
        social={(social.ok ? social.data[post.id] : undefined) ?? EMPTY_SOCIAL}
        signedIn={Boolean(user)}
        accepting={Boolean(listing?.ok && listing.data.accepting_requests)}
      />
    </div>
  );
}
