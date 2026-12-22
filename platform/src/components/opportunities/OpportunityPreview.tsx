import { getFormatter, getTranslations } from 'next-intl/server';
import Breadcrumbs from '@/components/shared/Breadcrumbs';
import JsonLd from '@/components/seo/JsonLd';
import { Link } from '@/i18n/navigation';
import { siteOrigin } from '@/lib/insights';
import { photoFor } from '@/lib/opportunity-photos';
import { related, type PublicOpportunity } from '@/lib/public-opportunity';
import { listPublicHub } from '@/server/public-opportunities';
import './opportunities.css';
import { AgencyMetadata, TypePhoto, ApplicationStatus, FundingSummary, LucideIcon, MembershipGate, TYPE_ICON } from './parts';
import RelatedOpportunities from './RelatedOpportunities';

/**
 * What a signed-out visitor sees at the address of an opportunity: breadcrumb, picture, title, agency, state, dates, a short public
 * summary, the membership gate and related opportunities. Only the approved public fields are read or passed in; eligibility,
 * documents, source and application links are not in this page's data at all (no overlay, no hidden element). `next` is this same
 * page, so signing in or registering returns the person to the exact opportunity.
 */
export default async function OpportunityPreview({ locale, item, next, verifiedAt }: { locale: string; item: PublicOpportunity; next: string; verifiedAt?: string | null }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const fmt = await getFormatter({ locale });
  const day = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' });
  const origin = siteOrigin();
  const hub = await listPublicHub();
  const more = hub.ok ? related(item, hub.data) : [];
  const rows: [string, string][] = [];
  if (item.startsOn) rows.push([t(item.type === 'event' ? 'card.starts' : item.type === 'announcement' ? 'card.published' : 'card.opens'), day(item.startsOn)]);
  if (item.closesOn) rows.push([t('card.closes'), item.type === 'tender' ? fmt.dateTime(new Date(item.closesOn), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }) : day(item.closesOn)]);
  if (item.location) rows.push([t('field.place'), item.location]);
  if (verifiedAt) rows.push([t('preview.verifiedLabel'), day(verifiedAt)]);
  const url = `${origin}/${locale}${item.path}`;

  return (
    <div className="xopp-page">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': url, url, name: item.title, description: item.summary ?? undefined, inLanguage: locale, isAccessibleForFree: true, dateModified: verifiedAt ?? undefined, publisher: { '@type': 'Organization', name: 'INOK', url: origin } },
          { '@type': 'BreadcrumbList', itemListElement: [
            { '@type': 'ListItem', position: 1, name: t('preview.home'), item: `${origin}/${locale}` },
            { '@type': 'ListItem', position: 2, name: t('hub.title'), item: `${origin}/${locale}/opportunities` },
            { '@type': 'ListItem', position: 3, name: item.title, item: url },
          ] },
        ],
      }} />
      <Breadcrumbs label={t('preview.breadcrumb')} items={[{ label: t('preview.home'), href: '/' }, { label: t('hub.title'), href: '/opportunities' }, { label: item.title }]} />
      <article className="xopp-detail" data-testid="public-opportunity" aria-labelledby="xopp-detail-h">
        <div className="xopp-detail-media"><TypePhoto type={item.type} seed={item.path} locale={locale} cover={item.cover} eager />{!item.cover && photoFor(item.type, item.path) ? <p className="xopp-credit">{t('preview.photoCredit', { name: photoFor(item.type, item.path)!.photographer })}</p> : null}</div>
        <header>
          <p className="xopp-top">
            <span className="xopp-cat"><LucideIcon name={TYPE_ICON[item.type]} size={16} />{t(`type.${item.type}`)}</span>
            {item.type !== 'news' ? <ApplicationStatus item={item} locale={locale} /> : null}
          </p>
          <h1 id="xopp-detail-h">{item.title}</h1>
          <AgencyMetadata provider={item.provider} label={t('card.agency')} />
          <FundingSummary funding={item.funding} locale={locale} />
        </header>
        {rows.length ? (
          <dl className="kv-grid" style={{ margin: 0 }}>
            {rows.map(([k, v]) => (
              <div key={k} className="kv">
                <dt className="kv-k">{k}</dt>
                <dd style={{ margin: 0 }}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <h2>{t('overview')}</h2>
        <p>{item.summary ?? t('noSummary')}</p>
        <p className="muted">{t('datesNote')}</p>
        <p className="muted">{t('preview.independent')}</p>
      </article>
      <MembershipGate locale={locale} next={next} />
      <RelatedOpportunities items={more} locale={locale} />
    </div>
  );
}

/** Unique title, description, canonical, language alternates and social tags from the published public fields. */
export function previewMetadata(item: PublicOpportunity, locale: string, origin: string) {
  const description = item.summary ?? undefined;
  const url = `${origin}/${locale}${item.path}`;
  return {
    title: item.title,
    description,
    alternates: { canonical: url, languages: Object.fromEntries(['en', 'ms', 'ta'].map((l) => [l, `${origin}/${l}${item.path}`])) },
    openGraph: { title: item.title, description, url, type: 'website' as const, siteName: 'INOK' },
    twitter: { card: 'summary' as const, title: item.title, description },
    robots: { index: true, follow: true },
  };
}
