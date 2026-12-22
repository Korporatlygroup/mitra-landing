import { getTranslations } from 'next-intl/server';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import type { InsightSector } from '@/lib/insights-links';

/** "Read related guides" for food and drink, and agriculture businesses: opens the existing Business Insights feed filtered by sector. */
export default async function RelatedGuides({ locale, sectors }: { locale: string; sectors: InsightSector[] }) {
  if (sectors.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'reg.guides' });
  return (
    <section className="notice" aria-labelledby="reg-guides-h" data-testid="related-guides" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
      <h2 id="reg-guides-h" style={{ margin: 0, fontSize: '1rem' }}>
        <Icon name="book" size={16} /> {t('title')}
      </h2>
      {sectors.map((s) => (
        <p key={s} style={{ margin: 0 }}>
          {t(s === 'agriculture' ? 'agri' : 'fnb')}{' '}
          <Link href={`/news?sector=${s}`} locale={locale} className="btn btn-secondary btn-sm">
            {t('cta')}
          </Link>
        </p>
      ))}
    </section>
  );
}
