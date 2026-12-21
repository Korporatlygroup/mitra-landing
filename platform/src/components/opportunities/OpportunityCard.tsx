import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { coverSrcSet, coverUrl } from '@/lib/insights';
import type { PublicOpportunity } from '@/lib/public-opportunity';
import './opportunities.css';
import { AgencyMetadata, Artwork, ApplicationStatus, DeadlineIndicator, FundingSummary, LucideIcon, TYPE_ICON } from './parts';

/** The picture: the article's own editorial cover (news only), else original INOK artwork. */
export function CardMedia({ item, eager }: { item: PublicOpportunity; eager?: boolean }) {
  const src = item.cover ? coverUrl(item.cover.path) : null;
  const srcSet = item.cover ? coverSrcSet(item.cover.path) : undefined;
  return (
    <span className="xopp-media">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} srcSet={srcSet} sizes={srcSet ? '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 24rem' : undefined} alt={item.cover?.alt ?? ''} width={1600} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <Artwork type={item.type} />
      )}
    </span>
  );
}

/**
 * One card for every type (grant, financing, training, event, tender, resource, announcement, news). Title, agency, deadline and
 * status are visible at a glance; the lock line says full details need an account. Use inside a <ul>. The same shape as the
 * shared opportunity cards of the Government Assistance redesign (kind, kindLabel, title, href, provider, status, summary, facts).
 */
export default async function OpportunityCard({ item, locale, eager }: { item: PublicOpportunity; locale: string; eager?: boolean }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  return (
    <li className={`xopp xopp-${item.type}`} data-type={item.type}>
      <CardMedia item={item} eager={eager} />
      <div className="xopp-body">
        <p className="xopp-top">
          <span className="xopp-cat"><LucideIcon name={TYPE_ICON[item.type]} size={16} />{t(`type.${item.type}`)}</span>
          {item.type !== 'news' ? <ApplicationStatus item={item} locale={locale} /> : null}
        </p>
        <h3 className="xopp-title"><Link href={item.path} locale={locale}>{item.title}</Link></h3>
        <AgencyMetadata provider={item.provider} label={t('card.agency')} />
        <FundingSummary amount={null} />
        {item.summary ? <p className="xopp-summary">{item.summary}</p> : null}
        <div className="xopp-foot">
          <DeadlineIndicator item={item} locale={locale} />
          <span className="xopp-more">{t('card.read')}<LucideIcon name="arrow" size={16} /></span>
          {item.type !== 'news' ? <span className="xopp-lock"><LucideIcon name="lock" size={14} />{t('card.lock')}</span> : null}
        </div>
      </div>
    </li>
  );
}

export async function FeaturedOpportunity({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  return (
    <section className={`xopp xopp-featured xopp-${item.type}`} aria-labelledby="xopp-featured-h" data-type={item.type}>
      <CardMedia item={item} eager />
      <div className="xopp-body">
        <p className="xopp-top">
          <span className="xopp-cat">{t('hub.featured')}</span>
          <span className="xopp-cat"><LucideIcon name={TYPE_ICON[item.type]} size={16} />{t(`type.${item.type}`)}</span>
          {item.type !== 'news' ? <ApplicationStatus item={item} locale={locale} /> : null}
        </p>
        <h2 className="xopp-title" id="xopp-featured-h"><Link href={item.path} locale={locale}>{item.title}</Link></h2>
        <AgencyMetadata provider={item.provider} label={t('card.agency')} />
        {item.summary ? <p className="xopp-summary">{item.summary}</p> : null}
        <div className="xopp-foot">
          <DeadlineIndicator item={item} locale={locale} />
          <span className="xopp-more">{t('card.read')}<LucideIcon name="arrow" size={16} /></span>
          {item.type !== 'news' ? <span className="xopp-lock"><LucideIcon name="lock" size={14} />{t('card.lock')}</span> : null}
        </div>
      </div>
    </section>
  );
}

/** A responsive grid: 3 columns on desktop, 2 on tablet, 1 on mobile. */
export function OpportunityGrid({ items, locale, label }: { items: PublicOpportunity[]; locale: string; label: string }) {
  return (
    <ul className="xopp-grid" aria-label={label}>
      {items.map((item, i) => <OpportunityCard key={item.path} item={item} locale={locale} eager={i < 3} />)}
    </ul>
  );
}
