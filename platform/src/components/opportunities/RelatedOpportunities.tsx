import { getTranslations } from 'next-intl/server';
import type { PublicOpportunity } from '@/lib/public-opportunity';
import { OpportunityGrid } from './OpportunityCard';

export default async function RelatedOpportunities({ items, locale, exclude }: { items: PublicOpportunity[]; locale: string; exclude?: string[] }) {
  if (!items.length) return null;
  const t = await getTranslations({ locale, namespace: 'pubopp.preview' });
  return (
    <section aria-labelledby="xopp-related-h" className="xopp-related">
      <h2 id="xopp-related-h">{t('related')}</h2>
      <OpportunityGrid items={items} locale={locale} label={t('related')} exclude={exclude} />
    </section>
  );
}
