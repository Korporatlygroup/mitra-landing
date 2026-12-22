import { assignPhotos } from '@/lib/opportunity-photos';
import { getFormatter, getTranslations } from 'next-intl/server';
import JsonLd from '@/components/seo/JsonLd';
import { FeaturedOpportunity, OpportunityGrid } from '@/components/opportunities/OpportunityCard';
import OpportunityFilters, { Pager } from '@/components/opportunities/OpportunityFilters';
import { DeadlineIndicator, LucideIcon } from '@/components/opportunities/parts';
import '@/components/opportunities/opportunities.css';
import { Link } from '@/i18n/navigation';
import { siteOrigin } from '@/lib/insights';
import { categoryCounts, daysLeft, HUB_PAGE_SIZE, searchItems, sortByDeadline, type PublicOpportunity } from '@/lib/public-opportunity';
import { listPublicHub } from '@/server/public-opportunities';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'pubopp.hub' });
  const url = `${siteOrigin()}/${locale}/opportunities`;
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    // Searches are not indexed; the plain hub and its category and page views are, all with the bare address as canonical.
    robots: { index: !sp.q, follow: true },
    alternates: { canonical: url, languages: Object.fromEntries(['en', 'ms', 'ta'].map((l) => [l, `${siteOrigin()}/${l}/opportunities`])) },
    openGraph: { type: 'website', url, title: t('metaTitle'), description: t('metaDescription'), siteName: 'INOK' },
    twitter: { card: 'summary', title: t('metaTitle'), description: t('metaDescription') },
  };
}

const first = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

/**
 * The public opportunity hub: anyone can browse previews of what the INOK team has reviewed and published (programmes through the
 * migration 295 projection, events, tenders, resources and announcements through the migration 299 projection, and public
 * articles). Only categories with records are offered. The full details are behind an account, enforced on the opportunity's own page.
 */
export default async function OpportunitiesHub({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'pubopp.hub' });
  const fmt = await getFormatter({ locale });
  const res = await listPublicHub();
  const everything = res.ok ? res.data : [];
  // The grid is opportunities only; bulletins have their own section below.
  const all = everything.filter((i) => i.type !== 'news');
  const bulletins = everything.filter((i) => i.type === 'news').sort((a, b) => ((b.startsOn ?? '') < (a.startsOn ?? '') ? -1 : 1)).slice(0, 4);
  const categories = categoryCounts(all);
  const type = categories.some((c) => c.type === first(sp.type)) ? first(sp.type) : '';
  const q = first(sp.q).trim().slice(0, 80);
  const plain = !type && !q;
  const matching = sortByDeadline(searchItems(all.filter((i) => !type || i.type === type), q));
  const page = Math.max(1, Math.min(Number.parseInt(first(sp.page), 10) || 1, 200));
  const featured: PublicOpportunity | null = plain && page === 1 && matching.length >= 4 ? (matching.find((i) => i.type !== 'news' && i.closesOn) ?? matching.find((i) => i.type !== 'news') ?? null) : null;
  const rest = featured ? matching.filter((i) => i !== featured) : matching;
  const pages = Math.max(1, Math.ceil(rest.length / HUB_PAGE_SIZE));
  const shown = rest.slice((Math.min(page, pages) - 1) * HUB_PAGE_SIZE, Math.min(page, pages) * HUB_PAGE_SIZE);
  const deadlines = all.filter((i) => i.closesOn && (daysLeft(i.closesOn) ?? -1) >= 0).sort((a, b) => (a.closesOn! < b.closesOn! ? -1 : 1)).slice(0, 5);
  const announcements = all.filter((i) => i.type === 'announcement').sort((a, b) => ((b.startsOn ?? '') < (a.startsOn ?? '') ? -1 : 1)).slice(0, 4);
  const events = all.filter((i) => i.type === 'event').slice(0, 4);
  const origin = siteOrigin();
  const day = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: d.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });
  const side = [
    { key: 'deadlines', title: t('deadlines'), items: deadlines, date: (i: PublicOpportunity) => i.closesOn },
    { key: 'announcements', title: t('announcements'), items: announcements, date: (i: PublicOpportunity) => i.startsOn },
    { key: 'events', title: t('events'), items: events, date: (i: PublicOpportunity) => i.startsOn },
  ].filter((s) => s.items.length > 0);

  return (
    <div className="xopp-hub">
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: t('title'), description: t('metaDescription'), url: `${origin}/${locale}/opportunities`, inLanguage: locale,
        mainEntity: { '@type': 'ItemList', itemListElement: shown.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.title, url: `${origin}/${locale}${i.path}` })) } }} />
      <header className="xopp-hub-head">
        <h1>{t('title')}</h1>
        <p>{t('sub')}</p>
      </header>

      {all.length === 0 ? (
        <section className="acard" aria-live="polite"><h2 style={{ margin: 0 }}>{t('empty')}</h2><p style={{ margin: 0 }}>{t('emptyBody')}</p></section>
      ) : (
        <>
          <OpportunityFilters locale={locale} q={q} type={type} categories={categories} total={all.length} />
          {featured ? <FeaturedOpportunity item={featured} locale={locale} /> : null}
          <p className="xopp-count" role="status">{t('results', { n: matching.length })}</p>
          {shown.length > 0 ? (
            <OpportunityGrid items={shown} locale={locale} label={t('list')} exclude={featured ? Object.values(assignPhotos([featured])) : []} />
          ) : !featured ? (
            <section className="acard"><h2 style={{ margin: 0 }}>{t('noMatch')}</h2><p style={{ margin: 0 }}>{t('noMatchBody')}</p><p style={{ margin: 0 }}><Link href="/opportunities" locale={locale} className="btn btn-secondary">{t('clear')}</Link></p></section>
          ) : null}
          <Pager locale={locale} page={Math.min(page, pages)} pages={pages} q={q} type={type} />
          {plain && page === 1 && side.length > 0 ? (
            <div className="xopp-side">
              {side.map((s) => (
                <section key={s.key} className="xopp-list" aria-labelledby={`xopp-${s.key}`}>
                  <h2 id={`xopp-${s.key}`}>{s.title}</h2>
                  <ul>
                    {s.items.map((i) => (
                      <li key={`${s.key}-${i.path}`}>
                        <Link href={i.path} locale={locale}>{i.title}</Link>
                        {s.key !== 'deadlines' && s.date(i) ? <time dateTime={s.date(i)!}>{day(s.date(i)!)}</time> : null}
                        {s.key === 'deadlines' ? <DeadlineIndicator item={i} locale={locale} /> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </>
      )}

      {bulletins.length > 0 ? (
        <section className="xopp-news" aria-labelledby="xopp-news-h">
          <h2 id="xopp-news-h">{t('news')}</h2>
          <ul>
            {bulletins.map((i) => (
              <li key={i.path}>
                <Link href={i.path} locale={locale}>{i.title}</Link>
                {i.startsOn ? <time dateTime={i.startsOn}>{day(i.startsOn)}</time> : null}
              </li>
            ))}
          </ul>
          <p style={{ margin: 0 }}><Link href="/news" locale={locale}>{t('newsAll')}</Link></p>
        </section>
      ) : null}

      <section className="xopp-gate" aria-labelledby="xopp-cta">
        <span className="xopp-gate-ico" aria-hidden="true"><LucideIcon name="lock" size={22} /></span>
        <div>
          <h2 id="xopp-cta">{t('ctaTitle')}</h2>
          <p>{t('ctaBody')}</p>
          <div className="catalogue-action-row">
            <Link href={`/signup?next=${encodeURIComponent(`/${locale}/business-help`)}`} locale={locale} className="btn btn-primary">{(await getTranslations({ locale, namespace: 'pubopp.gate' }))('register')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
