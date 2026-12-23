import { getTranslations } from 'next-intl/server';
import MarketCardView from '@/components/market/MarketCardView';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { mySavedListings } from '@/server/services/market';
import { requireSession } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { ...(await pageTitle((await params).locale, 'mkt.saved.title')), robots: { index: false, follow: false } };
}

/** The signed-in person's saved listings (private). A listing that is withdrawn or no longer public simply drops out of the list. */
export default async function SavedListingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSession({ locale, path: '/marketplace/saved' });
  const t = await getTranslations({ locale, namespace: 'mkt' });
  const saves = await mySavedListings(s.supabase);
  return (
    <div className="wide mk-page">
      <PageHeader
        title={t('saved.title')}
        sub={t('saved.sub')}
        actions={
          <Link href="/marketplace" className="btn btn-secondary">
            {t('saved.browse')}
          </Link>
        }
      />
      {saves.items.length === 0 ? (
        <EmptyState icon="heart" title={t('saved.emptyTitle')} text={t('saved.emptyBody')} />
      ) : (
        <ul className="mk-grid" aria-label={t('saved.title')}>
          {saves.items.map((i) => (
            <li key={i.id}>
              <MarketCardView item={i} locale={locale} saved signedIn returnPath="/marketplace/saved" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
