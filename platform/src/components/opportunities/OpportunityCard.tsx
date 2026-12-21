import { CalendarClock, CalendarDays, Lock, MapPin } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import SharedCard, { type OpportunityKind } from '@/components/shared/opportunity/OpportunityCard';
import { coverSrcSet, coverUrl } from '@/lib/insights';
import { daysLeft, opportunityState, type PublicOpportunity, type PublicOpportunityType } from '@/lib/public-opportunity';
import './opportunities.css';
import { AgencyMetadata, Artwork, ApplicationStatus, DeadlineIndicator, FundingSummary, LucideIcon, TYPE_ICON } from './parts';

/** The shared card has seven kinds; articles are shown as announcements, labelled "News". */
const KIND: Record<PublicOpportunityType, OpportunityKind> = { grant: 'grant', programme: 'grant', financing: 'financing', training: 'training', event: 'event', tender: 'tender', resource: 'resource', announcement: 'announcement', news: 'announcement' };
const TONE = { active: 'success', upcoming: 'info', unconfirmed: 'neutral', published: 'neutral' } as const;

/** The picture of the featured opportunity: the article's own editorial cover, else original INOK artwork (never a photo of the programme). */
export function CardMedia({ item, eager }: { item: PublicOpportunity; eager?: boolean }) {
  const src = item.cover ? coverUrl(item.cover.path) : null;
  const srcSet = item.cover ? coverSrcSet(item.cover.path) : undefined;
  return (
    <span className="xopp-media">
      {src ? (
        <img src={src} srcSet={srcSet} sizes={srcSet ? '(max-width: 899px) 100vw, 40rem' : undefined} alt={item.cover?.alt ?? ''} width={1600} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <Artwork type={item.type} />
      )}
    </span>
  );
}

/**
 * The public card is the shared opportunity card (platform/src/components/shared/opportunity) with a lock cue under the facts.
 * Only approved public fields are passed in. Use inside a <ul>.
 */
export default async function OpportunityCard({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const fmt = await getFormatter({ locale });
  const day = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: d.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });
  const rm = (v: number) => fmt.number(v, { style: 'currency', currency: 'MYR', maximumFractionDigits: 0 });
  const state = opportunityState(item);
  const left = item.closesOn ? daysLeft(item.closesOn) : null;
  const facts = [
    item.closesOn ? { icon: CalendarClock, label: t('card.closes'), value: <>{day(item.closesOn)}{left !== null && left >= 0 && left <= 30 ? <strong> ({t('deadline', { n: left })})</strong> : null}</> } : null,
    !item.closesOn && item.startsOn ? { icon: CalendarDays, label: t(item.type === 'event' ? 'card.starts' : item.type === 'announcement' || item.type === 'news' ? 'card.published' : 'card.opens'), value: day(item.startsOn) } : null,
    item.location ? { icon: MapPin, label: t('field.place'), value: item.location } : null,
  ].flatMap((f) => (f ? [f] : []));
  return (
    <SharedCard
      kind={KIND[item.type]}
      kindLabel={t(`type.${item.type}`)}
      title={item.title}
      href={item.path}
      provider={item.provider}
      providerLabel={t('card.agency')}
      status={item.type === 'news' ? undefined : { label: t(`state.${state}`), tone: TONE[state], prefix: `${t('card.status')}: `, code: state }}
      headline={item.funding && (item.funding.max ?? item.funding.min) !== null ? (item.funding.min !== null && item.funding.max !== null && item.funding.min !== item.funding.max ? t('funding.range', { min: rm(item.funding.min), max: rm(item.funding.max) }) : item.funding.max !== null ? t('funding.upTo', { max: rm(item.funding.max) }) : t('funding.from', { min: rm(item.funding.min!) })) : null}
      summary={item.summary}
      facts={facts}
      viewLabel={t('card.read')}
      extra={item.type === 'news' ? null : <p className="xopp-lock"><Lock size={14} aria-hidden="true" />{t('card.lock')}</p>}
    />
  );
}

export async function FeaturedOpportunity({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  return (
    <section className={`xopp-featured xopp-${item.type}`} aria-labelledby="xopp-featured-h" data-type={item.type}>
      <CardMedia item={item} eager />
      <div className="xopp-body">
        <p className="xopp-top">
          <span className="xopp-cat">{t('hub.featured')}</span>
          <span className="xopp-cat"><LucideIcon name={TYPE_ICON[item.type]} size={16} />{t(`type.${item.type}`)}</span>
          {item.type !== 'news' ? <ApplicationStatus item={item} locale={locale} /> : null}
        </p>
        <h2 className="xopp-title" id="xopp-featured-h"><Link href={item.path} locale={locale}>{item.title}</Link></h2>
        <AgencyMetadata provider={item.provider} label={t('card.agency')} />
        <FundingSummary funding={item.funding} locale={locale} />
        {item.summary ? <p className="xopp-summary">{item.summary}</p> : null}
        <div className="xopp-foot">
          <DeadlineIndicator item={item} locale={locale} />
          <span className="xopp-more">{t('card.read')}<LucideIcon name="arrow" size={16} /></span>
        </div>
      </div>
    </section>
  );
}

/** A responsive grid of shared cards: 3 columns on desktop, 2 on tablet, 1 on mobile. */
export function OpportunityGrid({ items, locale, label }: { items: PublicOpportunity[]; locale: string; label: string }) {
  return (
    <ul className="xopp-grid" aria-label={label}>
      {items.map((item) => <OpportunityCard key={item.path} item={item} locale={locale} />)}
    </ul>
  );
}
