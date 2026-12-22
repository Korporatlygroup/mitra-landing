import { CalendarClock, CalendarDays, Lock, MapPin } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import SharedCard, { type OpportunityKind } from '@/components/shared/opportunity/OpportunityCard';
import { daysLeft, type PublicOpportunity, type PublicOpportunityType } from '@/lib/public-opportunity';
import { punchline } from '@/lib/punchline';
import './opportunities.css';
import { assignPhotos } from '@/lib/opportunity-photos';
import { AgencyMetadata, TypePhoto, DeadlineIndicator, FundingSummary, LucideIcon, TYPE_ICON } from './parts';

/** The shared card has seven kinds; articles are shown as announcements, labelled "News". */
const KIND: Record<PublicOpportunityType, OpportunityKind> = { grant: 'grant', programme: 'grant', financing: 'financing', training: 'training', event: 'event', tender: 'tender', resource: 'resource', announcement: 'announcement', news: 'announcement' };

/**
 * The public card is the shared opportunity card (platform/src/components/shared/opportunity) with a lock cue under the facts.
 * Only approved public fields are passed in. Use inside a <ul>.
 */
export default async function OpportunityCard({ item, locale, photoKey }: { item: PublicOpportunity; locale: string; photoKey?: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const fmt = await getFormatter({ locale });
  const day = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: d.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });
  const rm = (v: number) => `RM\u00a0${fmt.number(v, { maximumFractionDigits: 0 })}`;
    const f = item.funding;
  const money = f && (f.max ?? f.min) !== null ? (f.min !== null && f.max !== null && f.min !== f.max ? t('funding.range', { min: rm(f.min), max: rm(f.max) }) : f.max !== null ? t('funding.upTo', { max: rm(f.max) }) : t('funding.from', { min: rm(f.min!) })) : null;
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
      headline={money ? <><span className="xopp-fl">{t('funding.short')}</span> {money}</> : null}
      summary={punchline(item, locale) ?? (item.provider ? t('card.byLine', { type: t(`type.${item.type}`), provider: item.provider }) : null)}
      facts={facts}
      media={<TypePhoto type={item.type} seed={item.path} text={[item.title, item.summary, item.provider].join(' ')} photoKey={photoKey} locale={locale} cover={item.cover} />}
      viewLabel={t('card.read')}
      extra={item.type === 'news' ? null : <p className="xopp-lock"><Lock size={14} aria-hidden="true" />{t('card.lock')}</p>}
    />
  );
}

export async function FeaturedOpportunity({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const line = punchline(item, locale) ?? (item.provider ? t('card.byLine', { type: t(`type.${item.type}`), provider: item.provider }) : null);
  return (
    <section className={`xopp-featured xopp-${item.type}`} aria-labelledby="xopp-featured-h" data-type={item.type}>
      <TypePhoto type={item.type} seed={item.path} text={[item.title, item.summary, item.provider].join(' ')} locale={locale} cover={item.cover} eager />
      <div className="xopp-body">
        <p className="xopp-top">
          <span className="xopp-cat">{t('hub.featured')}</span>
          <span className="xopp-cat"><LucideIcon name={TYPE_ICON[item.type]} size={16} />{t(`type.${item.type}`)}</span>
        </p>
        <h2 className="xopp-title" id="xopp-featured-h"><Link href={item.path} locale={locale}>{item.title}</Link></h2>
        <AgencyMetadata provider={item.provider} label={t('card.agency')} />
        <FundingSummary funding={item.funding} locale={locale} />
        {line ? <p className="xopp-summary">{line}</p> : null}
        <div className="xopp-foot">
          <DeadlineIndicator item={item} locale={locale} />
          <span className="xopp-more">{t('card.read')}<LucideIcon name="arrow" size={16} /></span>
        </div>
      </div>
    </section>
  );
}

/** A responsive grid of shared cards: 3 columns on desktop, 2 on tablet, 1 on mobile. */
export function OpportunityGrid({ items, locale, label, exclude }: { items: PublicOpportunity[]; locale: string; label: string; exclude?: string[] }) {
  const photos = assignPhotos(items, exclude);
  return (
    <ul className="xopp-grid" aria-label={label}>
      {items.map((item) => <OpportunityCard key={item.path} item={item} locale={locale} photoKey={photos[item.path]} />)}
    </ul>
  );
}
