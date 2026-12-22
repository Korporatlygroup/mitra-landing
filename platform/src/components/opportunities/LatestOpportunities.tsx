import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { listFundedOpportunities } from '@/server/public-opportunities';
import { OpportunityGrid } from './OpportunityCard';
import './opportunities.css';

/** A short strip of the latest published opportunities (the same card family as the public hub). Renders nothing when there are none. */
export default async function LatestOpportunities({ locale, count = 6 }: { locale: string; count?: number }) {
  const res = await listFundedOpportunities(count);
  const items = res.ok ? res.data : [];
  if (!items.length) return null;
  const t = await getTranslations({ locale, namespace: 'pubopp.latest' });
  return (
    <section aria-labelledby="xopp-latest" className="xopp-latest">
      <div className="xopp-latest-head">
        <h2 id="xopp-latest">{t('title')}</h2>
        <Link href="/opportunities" locale={locale}>{t('all')}</Link>
      </div>
      <OpportunityGrid items={items} locale={locale} label={t('title')} />
    </section>
  );
}
