import { getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import { Link } from '@/i18n/navigation';
import { getListing } from '@/server/services/directory';
import { getMarketProduct } from '@/server/services/market';
import { uuidSchema } from '@/lib/schemas';
import { startListingConversation } from '@/server/services/start-conversation';
import { requireSession } from '@/server/session';
import { openConversationAction } from './actions';

export const metadata = { robots: { index: false, follow: false } };

/**
 * "Message business". Signed-in: opens the person's conversation with this business (the existing open one, or a new one) and goes straight
 * to it; there is no form to fill in first. Signed-out: the session gate sends them to sign in or register with this page as the return
 * address, so they land in the same conversation afterwards. A link from another site never creates anything by itself: it asks first.
 */
export default async function MessageBusinessPage({ params, searchParams }: { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ error?: string; product?: string }> }) {
  const { locale, slug } = await params;
  const { error, product } = await searchParams;
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) notFound();
  const s = await requireSession({ locale, path: `/directory/${slug}/message` });
  const listing = await getListing(s.supabase, slug);
  if (!listing.ok) notFound();
  const name = listing.data.name;
  // "Message supplier" from a product page: the conversation is opened about that item (only when it belongs to this business and is public).
  const productId = uuidSchema.safeParse(product);
  const item = productId.success ? await getMarketProduct(s.supabase, productId.data) : null;
  const about = item && item.supplier.slug === slug ? item : null;
  const d = await getTranslations({ locale, namespace: 'deals' });
  const e = await getTranslations({ locale, namespace: 'errors' });
  const back = (
    <Link href={`/directory/${slug}`} locale={locale} className="btn btn-secondary">
      {d('msgBackToProfile')}
    </Link>
  );

  if (error) {
    return (
      <div className="wide">
        <ErrorState title={d('msgStartFailed', { name })} text={e.has(error) ? e(error) : e('internal')} action={back} />
      </div>
    );
  }

  const site = (await headers()).get('sec-fetch-site');
  if (site === 'cross-site') {
    return (
      <div className="wide">
        <EmptyState icon="message" title={d('msgConfirmTitle', { name })} text={d('msgConfirmText')} />
        <form action={openConversationAction} className="btn-row" style={{ justifyContent: 'center' }}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="slug" value={slug} />
          {about ? <input type="hidden" name="product" value={about.id} /> : null}
          <button type="submit" className="btn btn-primary">{d('msgOpen')}</button>
          {back}
        </form>
      </div>
    );
  }

  const r = await startListingConversation(s.supabase, s.user.id, slug, about ? about.name : d('msgTopic'), about ? (await getTranslations({ locale, namespace: 'mkt' }))('msgAboutListing', { name: about.name }) : d('msgOpeningNote'));
  if (!r.ok) redirect(`/${locale}/directory/${slug}/message?error=${encodeURIComponent(r.errorKey)}`);
  redirect(`/${locale}/enquiries/${r.data.id}`);
}
