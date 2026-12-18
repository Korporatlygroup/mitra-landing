import { getTranslations } from 'next-intl/server';
import DirectorySearch from '@/components/directory/DirectorySearch';
import BusinessCard from '@/components/public/BusinessCard';
import PageHeader from '@/components/shared/PageHeader';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { categoryGroups } from '@/lib/category-ui';
import { countryName, countryOptions } from '@/lib/countries';
import { directoryQuery, parseDirectoryFilters, type DirectoryFilters } from '@/lib/directory-filters';
import { pageTitle } from '@/lib/metadata';
import { searchListings, PAGE_SIZE, type ListingCard, type SearchResult } from '@/server/services/directory';
import { getOptionalUser } from '@/server/session';
import JsonLd from '@/components/seo/JsonLd';
import { siteOrigin } from '@/lib/insights';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale;
  const url = `${siteOrigin()}/${locale}/directory`;
  return { ...(await pageTitle(locale, 'dir.title')), description: 'Find verified Malaysian businesses, suppliers and services by category and state.', robots: { index: true, follow: true }, alternates: { canonical: url, languages: Object.fromEntries(['en', 'ms', 'ta'].map((l) => [l, `${siteOrigin()}/${l}/directory`])) }, openGraph: { type: 'website', url, title: 'Malaysian business directory | INOK', description: 'Find verified Malaysian businesses, suppliers and services.' } };
}

type Search = Parameters<typeof searchListings>[1];

/** One page of results. With "reviewed only" the pages are read up to a cap and filtered here, so counts and paging stay correct. */
async function load(db: NonNullable<Awaited<ReturnType<typeof getOptionalUser>>['supabase']>, f: Search, reviewedOnly: boolean): Promise<SearchResult | null> {
  if (!reviewedOnly) {
    const r = await searchListings(db, f);
    return r.ok ? r.data : null;
  }
  const items: ListingCard[] = [];
  let groups: SearchResult['groups'] = [];
  let categories: SearchResult['categories'] = [];
  for (let p = 1; p <= 10; p++) {
    const r = await searchListings(db, { ...f, page: p, limit: 24 });
    if (!r.ok) return null;
    ({ groups, categories } = r.data);
    items.push(...r.data.items.filter((b) => b.reviewed.some((c) => c.decided_at)));
    if (p * 24 >= r.data.total) break;
  }
  const page = f.page ?? 1;
  return { total: items.length, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), groups, categories };
}

export default async function DirectoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  const f = parseDirectoryFilters(await searchParams);
  const { supabase } = await getOptionalUser();
  const search: Search = { q: f.q, categories: f.categories, country: f.country === 'all' ? undefined : f.country, state: f.state, halal: f.halal, page: f.page };
  let data = supabase ? await load(supabase, search, f.reviewed) : null;
  // The halal filter belongs to food-related categories: a hand-made address without one drops the filter instead of applying it unseen.
  if (supabase && data && f.halal && !data.categories.some((c) => c.halal_applicable && f.categories.includes(c.slug))) {
    f.halal = undefined;
    data = await load(supabase, { ...search, halal: undefined }, f.reviewed);
  }

  const groups = data ? categoryGroups(locale, data.groups, data.categories) : [];
  const all = groups.flatMap((g) => g.items);
  const nameOf = (slug: string) => all.find((c) => c.slug === slug)?.name ?? slug;
  // Only industries that have a published business, busiest first: no empty tiles.
  const counts = new Map((data?.categories ?? []).map((c) => [c.slug, c.n ?? 0]));
  const tiles = all.filter((c) => (counts.get(c.slug) ?? 0) > 0).sort((a, b) => counts.get(b.slug)! - counts.get(a.slug)!).slice(0, 10);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const link = (change: Partial<DirectoryFilters>) => `/directory${directoryQuery({ ...f, page: 1, ...change })}`;
  const without = (slug: string): Partial<DirectoryFilters> => {
    const categories = f.categories.filter((c) => c !== slug);
    return { categories, halal: all.some((c) => c.halal && categories.includes(c.slug)) ? f.halal : undefined };
  };
  const active: { name: string; href: string }[] = [
    ...(f.q ? [{ name: `“${f.q}”`, href: link({ q: undefined }) }] : []),
    ...(f.country !== 'MY' ? [{ name: f.country === 'all' ? t('uiDir.allCountries') : countryName(locale, f.country), href: link({ country: 'MY' }) }] : []),
    ...(f.state ? [{ name: f.state, href: link({ state: undefined }) }] : []),
    ...f.categories.map((c) => ({ name: nameOf(c), href: link(without(c)) })),
    ...(f.halal ? [{ name: t(f.halal === 'non_halal' ? 'uiDir.halalNo' : 'uiDir.halalYes'), href: link({ halal: undefined }) }] : []),
    ...(f.reviewed ? [{ name: t('dir2.reviewedOnly'), href: link({ reviewed: false }) }] : []),
  ];

  return (
    <div className="wide dir">
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Malaysian business directory', description: 'Find verified Malaysian businesses, suppliers and services.', url: `${siteOrigin()}/${locale}/directory`, isPartOf: { '@type': 'WebSite', name: 'INOK', url: siteOrigin() } }} />
      <PageHeader title={t('dir.title')} help="country-halal-filters" locale={locale} />
      <p className="dirx-lead">{t('dirx.lead')}</p>
      <DirectorySearch filters={f} groups={groups} countries={countryOptions(locale)} total={data?.total ?? 0} />

      {tiles.length > 0 ? (
        <nav aria-labelledby="dir-browse">
          <h2 id="dir-browse" className="dirx-h">
            {t('dirx.browse')}
          </h2>
          <ul className="dir-tiles">
            {tiles.map((c) => {
              const on = f.categories.includes(c.slug);
              return (
                <li key={c.slug}>
                  <Link href={link(on ? without(c.slug) : { categories: [...f.categories, c.slug] })} aria-current={on ? 'true' : undefined} className="dir-tile" scroll={false}>
                    <Icon name={c.icon} size={20} stroke={1.8} />
                    <span className="dir-tile-name">{c.name}</span>
                    <span className="dir-tile-n">
                      <span aria-hidden="true">{counts.get(c.slug)}</span>
                      <span className="sr">{t('dirx.listed', { n: counts.get(c.slug)! })}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <section aria-labelledby="dir-results" className="dirx-results">
        <div className="dirx-results-head">
          <h2 id="dir-results" className="dirx-h" aria-live="polite">
            {data ? t('dir2.results', { n: data.total }) : t('uiDir.results')}
          </h2>
          <div className="dirx-view" role="group" aria-label={t('dirx.layout')}>
            {(['grid', 'list'] as const).map((v) => (
              <Link key={v} href={link({ view: v === 'list' ? 'list' : undefined, page: f.page })} scroll={false} aria-current={(f.view ?? 'grid') === v ? 'true' : undefined} aria-label={t(`dirx.${v}`)} title={t(`dirx.${v}`)}>
                <Icon name={v} size={18} />
              </Link>
            ))}
          </div>
          {active.length > 0 ? (
            <ul className="pill-list" aria-label={t('uiDir.activeFilters')}>
              {active.map((a) => (
                <li key={a.name}>
                  <Link href={a.href} className="pill-x" aria-label={t('uiDir.remove', { name: a.name })} scroll={false}>
                    {a.name}
                    <Icon name="x" size={14} stroke={2.4} />
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/directory" className="pill-clear" scroll={false}>
                  {t('uiDir.clearAll')}
                </Link>
              </li>
            </ul>
          ) : null}
        </div>
        <p className="review-explain">{t('dir.reviewLimit')}</p>

        {!data ? (
          <p className="message message-error" role="alert">
            {t('dir.unavailable')}
          </p>
        ) : data.items.length === 0 ? (
          <div className="empty">
            <h3 style={{ margin: 0, fontSize: '1.125rem' }}>{t(active.length > 0 || data.total > 0 ? 'dir.noneTitle' : 'dir.noneYetTitle')}</h3>
            <p className="mut" style={{ margin: 0 }}>
              {t(active.length > 0 || data.total > 0 ? 'dir.noneBody' : 'dir.noneYetBody')}
            </p>
            {active.length > 0 ? (
              <p className="mut" style={{ margin: 0 }}>
                {t('uiDir.emptyTips')}
              </p>
            ) : null}
            <div className="dirx-empty-actions">
              {f.country !== 'all' ? (
                <Link href={link({ country: 'all', state: undefined })} className="btn btn-secondary">
                  {t('uiDir.emptyAllCountries')}
                </Link>
              ) : null}
              {active.length > 0 ? (
                <Link href="/directory" className="btn btn-secondary">
                  {t('dir.noneClear')}
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <ul className={f.view ? 'biz-grid biz-list' : 'biz-grid'}>
              {data.items.map((b) => (
                <li key={b.slug}>
                  <BusinessCard b={b} locale={locale} withDesc />
                </li>
              ))}
            </ul>
            {pages > 1 ? (
              <nav aria-label={t('dir.pages')} className="dir-pages">
                {f.page > 1 ? (
                  <Link href={link({ page: f.page - 1 })} className="btn btn-secondary">
                    {t('dir.prev')}
                  </Link>
                ) : null}
                <span>{t('dir.pageOf', { page: f.page, pages })}</span>
                {f.page < pages ? (
                  <Link href={link({ page: f.page + 1 })} className="btn btn-secondary">
                    {t('dir.next')}
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </section>

      <div className="dir-banner">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 320px' }}>
          <strong>{t('dir2.canTFind')}</strong>
          <span style={{ color: '#f6d6e1' }}>{t('dir2.canTFindSub')}</span>
        </div>
        <Link href="/requests/new" className="btn btn-gold">
          {t('dir2.postRequest')}
        </Link>
      </div>
    </div>
  );
}
