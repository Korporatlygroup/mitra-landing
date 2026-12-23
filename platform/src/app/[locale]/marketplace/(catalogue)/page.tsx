import { Heart } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import BrowseSwitch from '@/components/market/BrowseSwitch';
import MarketCardView from '@/components/market/MarketCardView';
import MarketSearch from '@/components/market/MarketSearch';
import ActiveFilterChips from '@/components/shared/ActiveFilterChips';
import Pagination from '@/components/shared/Pagination';
import PageHeader from '@/components/shared/PageHeader';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { hreflangLanguages } from '@/lib/alternates';
import { categoryGroups } from '@/lib/category-ui';
import { siteOrigin } from '@/lib/insights';
import { MARKET_PAGE_SIZE, marketQuery, parseMarketFilters, type MarketFilters } from '@/lib/market';
import { pageTitle } from '@/lib/metadata';
import { mySavedListings, searchMarket } from '@/server/services/market';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = (await params).locale;
  const url = `${siteOrigin()}/${locale}/marketplace`;
  const t = await getTranslations({ locale, namespace: 'mkt' });
  return { ...(await pageTitle(locale, 'mkt.title')), description: t('metaDescription'), robots: { index: true, follow: true }, alternates: { canonical: url, languages: hreflangLanguages('/marketplace') } };
}

export default async function MarketplacePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'mkt' });
  const tu = await getTranslations({ locale, namespace: 'uiDir' });
  const f = parseMarketFilters(await searchParams);
  const { supabase, user } = await getOptionalUser();
  const res = supabase ? await searchMarket(supabase, f) : null;
  const data = res?.ok ? res.data : null;
  const saved = supabase && user ? (await mySavedListings(supabase)).ids : [];

  const groups = data ? categoryGroups(locale, data.groups, data.categories) : [];
  const all = groups.flatMap((g) => g.items);
  const nameOf = (slug: string) => all.find((c) => c.slug === slug)?.name ?? slug;
  const counts = new Map((data?.categories ?? []).map((c) => [c.slug, c.n ?? 0]));
  const tiles = all.filter((c) => (counts.get(c.slug) ?? 0) > 0).sort((a, b) => counts.get(b.slug)! - counts.get(a.slug)!).slice(0, 10);
  const pages = data ? Math.max(1, Math.ceil(data.total / MARKET_PAGE_SIZE)) : 1;
  const link = (change: Partial<MarketFilters>) => `/marketplace${marketQuery({ ...f, page: 1, ...change })}`;
  const active: { name: string; href: string }[] = [
    ...(f.q ? [{ name: `“${f.q}”`, href: link({ q: undefined }) }] : []),
    ...(f.kind ? [{ name: t(`filters.kinds.${f.kind}`), href: link({ kind: undefined }) }] : []),
    ...(f.state ? [{ name: f.state, href: link({ state: undefined }) }] : []),
    ...f.categories.map((c) => ({ name: nameOf(c), href: link({ categories: f.categories.filter((x) => x !== c) }) })),
    ...(f.price ? [{ name: t(`filters.prices.${f.price}`), href: link({ price: undefined }) }] : []),
    ...(f.availability ? [{ name: t(`filters.avails.${f.availability}`), href: link({ availability: undefined }) }] : []),
  ];
  const returnPath = `/marketplace${marketQuery(f)}`;

  return (
    <div className="wide dir mk-page">
      <PageHeader title={t('title')} sub={t('lead')} />
      <div className="mk-toolbar">
        <BrowseSwitch current="marketplace" />
        <Link href="/marketplace/saved" className="btn btn-secondary">
          <Heart size={16} aria-hidden="true" />
          {t('saved.link')}
        </Link>
      </div>
      <MarketSearch filters={f} groups={groups} total={data?.total ?? 0} />

      {tiles.length > 0 ? (
        <nav aria-labelledby="mk-browse">
          <h2 id="mk-browse" className="dirx-h">
            {t('browse')}
          </h2>
          <ul className="dir-tiles">
            {tiles.map((c) => {
              const on = f.categories.includes(c.slug);
              return (
                <li key={c.slug}>
                  <Link href={link(on ? { categories: f.categories.filter((x) => x !== c.slug) } : { categories: [...f.categories, c.slug] })} aria-current={on ? 'true' : undefined} className="dir-tile" scroll={false}>
                    <Icon name={c.icon} size={20} stroke={1.8} />
                    <span className="dir-tile-name">{c.name}</span>
                    <span className="dir-tile-n">
                      <span aria-hidden="true">{counts.get(c.slug)}</span>
                      <span className="sr">{t('listed', { n: counts.get(c.slug)! })}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <section aria-labelledby="mk-results" className="dirx-results">
        <div className="dirx-results-head">
          <h2 id="mk-results" className="dirx-h" aria-live="polite">
            {data ? t('results', { n: data.total }) : t('title')}
          </h2>
        </div>
        <ActiveFilterChips chips={active.map((a) => ({ key: a.name, label: a.name, href: a.href }))} label={tu('activeFilters')} removeLabel={(name) => tu('remove', { name })} clear={{ href: '/marketplace', label: tu('clearAll') }} />

        {!data ? (
          <div className="message message-error" role="alert">
            <p style={{ margin: 0 }}>{t('unavailable')}</p>
            <p style={{ margin: '8px 0 0' }}>
              <Link href={link({})} className="btn btn-secondary btn-sm">
                {t('retry')}
              </Link>
            </p>
          </div>
        ) : data.items.length === 0 ? (
          <div className="empty">
            <h3 style={{ margin: 0, fontSize: '1.125rem' }}>{t(active.length > 0 ? 'noneTitle' : 'noneYetTitle')}</h3>
            <p className="mut" style={{ margin: 0 }}>
              {t(active.length > 0 ? 'noneBody' : 'noneYetBody')}
            </p>
            <div className="dirx-empty-actions">
              {active.length > 0 ? (
                <Link href="/marketplace" className="btn btn-secondary">
                  {t('clearFilters')}
                </Link>
              ) : null}
              <Link href="/directory" className="btn btn-secondary">
                {t('browseBusinesses')}
              </Link>
              <Link href="/requests/new" className="btn btn-primary">
                {t('postRequest')}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <ul className="mk-grid">
              {data.items.map((i) => (
                <li key={i.id}>
                  <MarketCardView item={i} locale={locale} saved={saved.includes(i.id)} signedIn={Boolean(user)} returnPath={returnPath} />
                </li>
              ))}
            </ul>
            <Pagination page={f.page} pages={pages} hrefFor={(page) => link({ page })} label={t('pages')} prev={t('prev')} next={t('next')} pageLabel={(page) => t('pageOf', { page, pages })} />
          </>
        )}
      </section>
    </div>
  );
}
