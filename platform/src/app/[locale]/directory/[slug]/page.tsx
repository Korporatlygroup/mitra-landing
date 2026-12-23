import { getTranslations } from 'next-intl/server';
import { hreflangLanguages } from '@/lib/alternates';
import { notFound } from 'next/navigation';
import ActionForm from '@/components/ActionForm';
import { SelectField, TextArea } from '@/components/Field';
import ListingView from '@/components/ListingView';
import BusinessUpdates from '@/components/posts/BusinessUpdates';
import FollowButton from '@/components/posts/FollowButton';
import { getBusinessFollow, getPostSocial, getPublicPosts } from '@/server/services/posts';
import EnquiryDialog from '@/components/public/EnquiryDialog';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { eligibleBuyerOrgs } from '@/lib/buyer-orgs';
import { REPORT_REASONS } from '@/lib/schemas';
import { getListing } from '@/server/services/directory';
import { listPublicProducts } from '@/server/services/biz-products';
import { publicMedia } from '@/server/services/listing-media';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser } from '@/server/session';
import { reportAction } from '../actions';
import { siteOrigin } from '@/lib/insights';
import JsonLd from '@/components/seo/JsonLd';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const { supabase } = await getOptionalUser();
  const r = supabase ? await getListing(supabase, slug) : null;
  const t = await getTranslations({ locale, namespace: 'dir' });
  const name = r?.ok ? r.data.name : t('title');
  const description = r?.ok ? (r.data.headline || r.data.description || `Verified Malaysian business listed on INOK.`) : 'Verified Malaysian business directory listing.';
  const url = `${siteOrigin()}/${locale}/directory/${slug}`;
  return { title: name, description, robots: { index: Boolean(r?.ok), follow: true }, alternates: { canonical: url, languages: hreflangLanguages(`/directory/${slug}`) }, openGraph: { type: 'profile', url, title: name, description } };
}

export default async function ListingPage({ params, searchParams }: { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ ask?: string }> }) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  const ask = sp.ask === '1';
  const t = await getTranslations({ locale });
  const { supabase, user } = await getOptionalUser();
  if (!supabase) notFound();
  const r = await getListing(supabase, slug);
  if (!r.ok) notFound();
  const b = r.data;
  const [{ data: publishedReviews }, products, media, posts] = await Promise.all([supabase.rpc('list_published_business_reviews', { p_slug: slug }), listPublicProducts(supabase, slug), publicMedia(supabase, [slug]), getPublicPosts(supabase, slug)]);
  const [follow, social] = await Promise.all([getBusinessFollow(supabase, slug), getPostSocial(supabase, posts.ok ? posts.data.posts.map((p) => p.id) : [])]);

  const memberships = user ? await listMyMemberships(supabase, user.id) : [];
  const orgs = eligibleBuyerOrgs(memberships);
  // Signing in returns here with the same dialog open.
  const next = encodeURIComponent(`/${locale}/directory/${slug}`);

  const reviewList =
    (publishedReviews?.length ?? 0) > 0 ? (
      <section aria-labelledby="reviews-h">
        <h2 id="reviews-h" style={{ marginTop: 0 }}>
          {t('p4.publishedReviews')}
        </h2>
        <ul className="card-list">
          {publishedReviews!.map((review: { rating: number; review_text: string; seller_response: string | null; created_at: string }, index: number) => (
            <li key={`${review.created_at}-${index}`} className="card" style={{ boxShadow: 'none' }}>
              <strong>{review.rating}/5</strong> ·{' '}
              <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString(locale)}</time>
              <p>{review.review_text}</p>
              {review.seller_response ? (
                <p>
                  {t('p4.sellerResponse')}: {review.seller_response}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    ) : undefined;

  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: b.name, description: b.description ?? b.headline ?? undefined, url: `${siteOrigin()}/${locale}/directory/${slug}`, address: { '@type': 'PostalAddress', addressRegion: b.state ?? undefined, addressCountry: 'MY' }, areaServed: b.serves_nationwide ? 'Malaysia' : b.serves_states }} />
      <ListingView
        data={{ ...b, slug, products }}
        media={media.get(slug)}
        locale={locale}
        back={
          <Link href="/directory" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
            <Icon name="back" size={16} stroke={2.2} />
            {t('dir2.back')}
          </Link>
        }
        actions={
          <>
            <EnquiryDialog slug={slug} name={b.name} accepting={b.accepting_requests} signedIn={Boolean(user)} orgs={orgs.map((m) => ({ id: m.org.id, name: m.org.name }))} autoOpen={ask} />
            {!follow.ok ? null : follow.data.own ? (
              <span className="mut follow-count" data-testid="follower-count">
                {t('social.followers', { n: follow.data.followers })}
              </span>
            ) : (
              <FollowButton slug={slug} initial={follow.data.following} followers={follow.data.followers} signedIn={Boolean(user)} showCount />
            )}
          </>
        }
        reviews={reviewList}
        updates={
          posts.ok && posts.data.posts.length > 0 ? (
            <BusinessUpdates slug={slug} business={posts.data.business} initial={posts.data.posts} total={posts.data.total} accepting={b.accepting_requests} signedIn={Boolean(user)} social={social.ok ? social.data : {}} />
          ) : undefined
        }
      />

      <section aria-labelledby="rep-h" className="wide" style={{ marginTop: 28 }}>
        <h2 id="rep-h" style={{ fontSize: '1rem' }}>
          {t('rep.title')}
        </h2>
        {user ? (
          <details className="card">
            <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 700 }}>{t('rep.open')}</summary>
            <ActionForm action={reportAction} submitLabel={t('rep.send')} variant="secondary">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="type" value="listing" />
              <input type="hidden" name="target" value={slug} />
              <SelectField id="reason" name="reason" label={t('rep.reason')} defaultValue="misleading">
                {REPORT_REASONS.map((x) => (
                  <option key={x} value={x}>
                    {t(`rep.reasons.${x}`)}
                  </option>
                ))}
              </SelectField>
              <TextArea id="rnote" name="note" label={t('rep.note')} maxLength={500} />
            </ActionForm>
          </details>
        ) : (
          <p>
            <Link href={`/login?next=${next}`}>{t('rep.signIn')}</Link>
          </p>
        )}
      </section>
    </>
  );
}
