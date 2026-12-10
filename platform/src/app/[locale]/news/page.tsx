import { getFormatter, getTranslations } from 'next-intl/server';
import BulletinPrefs from '@/components/workspace/BulletinPrefs';
import Icon from '@/components/ui/Icon';
import { CAT_STYLE } from '@/components/workspace/NewsCategoryTile';
import { Link } from '@/i18n/navigation';
import { catName } from '@/lib/category';
import { coverUrl, recommend, siteOrigin, todayMy, type Reason, type ReaderProfile } from '@/lib/insights';
import { getOptionalUser } from '@/server/session';
import { getMatchProfile } from '@/server/services/gov';
import { getNewsPrefs, listNews, newsDeadlines, searchInsights, NEWS_CATEGORIES, NEWS_PAGE, NEWS_TAGS, type NewsCategory, type NewsItem, type NewsTag } from '@/server/services/news';
import { getBusinessProfile, listCategories } from '@/server/services/verification';
import { getWorkspace } from '@/server/workspace';
import { toggleSaveNewsAction } from './actions';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'news2' });
  const url = `${siteOrigin()}/${locale}/news`;
  return {
    title: t('title'),
    description: t('hub.metaDescription'),
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title: t('title'), description: t('hub.metaDescription'), siteName: 'INOK' },
  };
}

const TAG_LABEL = { equipment: 'topicEquipment', financing: 'topicFinancing', trade_fairs: 'topicTradeFairs', ai_adoption: 'topicAi', international: 'topicInternational' } as const;
const REASON_LABEL: Record<Reason, string> = { industry: 'rIndustry', state: 'rState', interest: 'rInterest', market: 'rMarket', followed: 'rFollowed' };

export default async function NewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const { supabase, user } = await getOptionalUser();
  if (!supabase) return <p className="message message-error">{t('dir.unavailable')}</p>;

  // What we know about the signed-in business (used only to order what it sees, never shown to others).
  const ws = user ? await getWorkspace() : null;
  const prefs = user ? await getNewsPrefs(supabase) : null;
  let reader: ReaderProfile | null = null;
  let sectorName: string | null = null;
  if (ws?.org && ws.kind === 'business') {
    const [prof, cats, match] = await Promise.all([getBusinessProfile(supabase, ws.org.id), listCategories(supabase), getMatchProfile(supabase, ws.org.id)]);
    const cat = cats.find((c) => c.id === prof?.category_id);
    sectorName = cat ? catName(locale, cat) : null;
    const m = match.ok ? match.data : null;
    reader = {
      sectors: [...new Set([cat?.slug, ...(m?.industries ?? [])].filter((s): s is string => Boolean(s)))],
      state: prof?.state ?? null,
      interests: [...(m?.interests ?? []), ...(m?.needs ?? [])],
      markets: m?.target_markets ?? [],
      follows: prefs?.ok ? NEWS_TAGS.filter((k) => prefs.data[k]) : [],
    };
  }
  const personal = Boolean(reader && (reader.sectors.length || reader.state || reader.interests.length || reader.follows.length));

  const q = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const raw = typeof sp.topic === 'string' ? sp.topic : '';
  const topics: readonly string[] = [...new Set<string>([...NEWS_CATEGORIES, ...NEWS_TAGS])];
  const topic: string = raw === 'saved' && user ? 'saved' : raw === 'for-you' && personal ? 'for-you' : topics.includes(raw) ? raw : personal && !raw && !q ? 'for-you' : 'all';
  const page = Math.max(1, Math.min(80, Number(typeof sp.page === 'string' ? sp.page : '1') || 1));

  let data: { total: number; items: NewsItem[] } = { total: 0, items: [] };
  const reasons = new Map<string, Reason[]>();
  if (q) {
    const found = await searchInsights(supabase, q, null);
    data = { total: found.ok ? found.data.length : 0, items: found.ok ? found.data : [] };
  } else if (topic === 'for-you' && reader) {
    const res = await listNews(supabase, { limit: 50 });
    const ranked = recommend(res.ok ? res.data.items : [], reader);
    for (const r of ranked) reasons.set(r.item.id, r.reasons);
    data = { total: ranked.length, items: ranked.slice((page - 1) * NEWS_PAGE, page * NEWS_PAGE).map((r) => r.item) };
  } else {
    const res = await listNews(supabase, { category: topics.includes(topic) ? (topic as NewsCategory | NewsTag) : null, savedOnly: topic === 'saved', page });
    if (res.ok) data = res.data;
  }
  const pages = Math.max(1, Math.ceil(data.total / NEWS_PAGE));
  const [deadlines, latest] = await Promise.all([newsDeadlines(supabase, 5), listNews(supabase, { limit: 50 })]);
  const featured = latest.ok ? latest.data.items.filter((n) => n.featured && (!n.deadline_on || n.deadline_on >= todayMy())).slice(0, 3) : [];
  const href = (tp: string, p = 1) => `/news?topic=${tp}${p > 1 ? `&page=${p}` : ''}`;
  const day = (d: string) => fmt.dateTime(new Date(d), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  const topicLabel = (k: string) => (k in TAG_LABEL ? t(`news2.${TAG_LABEL[k as keyof typeof TAG_LABEL]}`) : t(`news2.hub.cat.${k as NewsCategory}`));
  const chips = [
    ...(personal ? [{ key: 'for-you', label: t('news2.chipFor') }] : []),
    { key: 'all', label: t('news2.chipAll') },
    ...topics.map((k) => ({ key: k, label: topicLabel(k) })),
    ...(user ? [{ key: 'saved', label: t('news2.chipSaved') }] : []),
  ];

  const card = (n: NewsItem, big: boolean) => {
    const cover = coverUrl(n.cover_path);
    // Outside the ranked view, a followed topic is still labelled (also for people without a business).
    const why = reasons.get(n.id) ?? (n.tags?.some((k) => prefs?.ok && prefs.data[k]) ? (['followed'] as Reason[]) : []);
    return (
      <article key={n.id} className={`ncard${big ? ' ncard-feature' : ''}`}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" loading="lazy" width={640} height={336} style={{ width: '100%', height: 'auto', aspectRatio: '40 / 21', objectFit: 'cover', borderRadius: 12 }} />
        ) : null}
        <div className="meta">
          <span className="chip-x brand">{t(`news2.hub.cat.${n.category}`)}</span>
          {why.map((r) => (
            <span key={r} className="chip-x green">
              {t(r === 'followed' ? 'news2.followed' : `news2.hub.${REASON_LABEL[r]}`)}
            </span>
          ))}
          <span>{[n.publisher, day(n.published_at), ...n.states].filter(Boolean).join(' · ')}</span>
        </div>
        {big ? (
          <h2 style={{ margin: 0, fontSize: '1.375rem', lineHeight: 1.3 }} lang={n.language}>
            <Link href={`/news/${n.slug}`}>{n.title}</Link>
          </h2>
        ) : (
          <h3 lang={n.language}>
            <Link href={`/news/${n.slug}`}>{n.title}</Link>
          </h3>
        )}
        <p lang={n.language}>{n.summary}</p>
        {n.deadline_on ? (
          <span className="chip-x gold" style={{ alignSelf: 'flex-start' }}>
            {t('news2.closes', { date: fmt.dateTime(new Date(`${n.deadline_on}T00:00:00Z`), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) })}
          </span>
        ) : null}
        <div className="btn-row" style={{ marginTop: 4 }}>
          <Link className="btn btn-primary btn-sm" href={`/news/${n.slug}`}>
            {t('news2.read')}
          </Link>
          {user ? (
            <form action={toggleSaveNewsAction}>
              <input type="hidden" name="postId" value={n.id} />
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="save" value={n.saved ? '0' : '1'} />
              <button type="submit" className="btn btn-secondary btn-sm" aria-pressed={n.saved} aria-label={t(n.saved ? 'news2.unsaveAria' : 'news2.saveAria', { title: n.title })}>
                <Icon name="bookmark" size={16} />
                {n.saved ? t('news2.unsave') : t('news2.save')}
              </button>
            </form>
          ) : null}
        </div>
      </article>
    );
  };

  const [first, ...rest] = data.items;
  const showFeature = page === 1 && !q && topic !== 'saved' && Boolean(first);

  return (
    <div className="wide" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <PageHeader title={t('news2.title')} sub={personal && sectorName && reader?.state ? t('news2.subFor', { category: sectorName, state: reader.state }) : t('news2.subPublic')} />
        </div>
      </div>

      <form role="search" method="get" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: '1 1 240px', margin: 0 }}>
          <label htmlFor="insight-q">{t('news2.hub.searchLabel')}</label>
          <input id="insight-q" name="q" type="search" minLength={2} maxLength={80} defaultValue={q} />
        </div>
        <button type="submit" className="btn btn-secondary">
          {t('news2.hub.search')}
        </button>
      </form>

      {/* One swipeable line: there are too many topics to wrap on a phone. */}
      <nav aria-label={t('news2.filters')} className="fchip-row" style={{ flexWrap: 'nowrap', overflowX: 'auto', whiteSpace: 'nowrap', paddingBottom: 4 }}>
        {chips.map((c) => (
          <Link key={c.key} href={href(c.key)} className="fchip" style={{ flex: 'none' }} aria-current={!q && topic === c.key ? 'true' : undefined}>
            {c.label}
          </Link>
        ))}
      </nav>

      {featured.length && !q && page === 1 && topic === 'all' ? (
        <section aria-labelledby="featured-h">
          <h2 id="featured-h" style={{ fontSize: '1.125rem' }}>
            {t('news2.hub.featured')}
          </h2>
          <div className="xgrid xgrid-2">{featured.map((n) => card(n, false))}</div>
        </section>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {q ? <h2 style={{ margin: 0, fontSize: '1.125rem' }}>{t('news2.hub.results', { count: data.total, q })}</h2> : null}
          {data.items.length === 0 ? (
            <div className="empty">
              <strong>{t('news2.empty')}</strong>
              <span className="mut">{topic === 'saved' ? t('news2.emptySaved') : t('news2.emptyBody')}</span>
            </div>
          ) : (
            <>
              {showFeature && first ? card(first, true) : null}
              <div className="xgrid xgrid-2">{(showFeature ? rest : data.items).map((n) => card(n, false))}</div>
            </>
          )}
          {pages > 1 && !q ? (
            <nav aria-label={t('dir.pages')} className="dir-pages">
              {page > 1 ? (
                <Link className="btn btn-secondary btn-sm" href={href(topic, page - 1)}>
                  {t('news2.prev')}
                </Link>
              ) : null}
              <span>{t('news2.pageOf', { page, pages })}</span>
              {page < pages ? (
                <Link className="btn btn-secondary btn-sm" href={href(topic, page + 1)}>
                  {t('news2.next')}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>

        <aside style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {prefs?.ok ? (
            <BulletinPrefs initial={prefs.data} />
          ) : (
            <div className="card" style={{ background: 'var(--ink)', color: '#fff', borderColor: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: '1.0625rem' }}>{t('news2.signInCta')}</strong>
              <span style={{ color: '#c3cec9', fontSize: '0.875rem', lineHeight: 1.55 }}>{t('news2.signInBody')}</span>
              <Link className="btn btn-gold" href="/signup">
                {t('news2.hub.register')}
              </Link>
              <Link className="btn btn-secondary" href={`/login?next=${encodeURIComponent(`/${locale}/news`)}`}>
                {t('news2.signIn')}
              </Link>
            </div>
          )}
          <div className="card" style={{ padding: 22 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.0625rem' }}>{t('news2.deadlinesTitle')}</h2>
            {deadlines.ok && deadlines.data.length > 0 ? (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {deadlines.data.map((d) => {
                  const when = new Date(`${d.deadline_on}T00:00:00Z`);
                  return (
                    <li key={d.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid #f3ebdc' }}>
                      <span className="date-block" aria-hidden="true">
                        <strong>{fmt.dateTime(when, { day: 'numeric', timeZone: 'UTC' })}</strong>
                        <small>{fmt.dateTime(when, { month: 'short', timeZone: 'UTC' })}</small>
                      </span>
                      <Link href={`/news/${d.id}`} aria-label={t('news2.deadlineAria', { title: d.title, date: fmt.dateTime(when, { dateStyle: 'medium', timeZone: 'UTC' }) })} style={{ color: 'var(--ink)', textDecoration: 'none', fontWeight: 700, fontSize: '0.9rem' }}>
                        {d.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mut" style={{ margin: 0 }}>
                {t('news2.deadlinesNone')}
              </p>
            )}
          </div>
          <div className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: '1.0625rem' }}>{t('news2.hub.nextTitle')}</h2>
            <Link href="/business-help">{t('news2.hub.findOpportunities')}</Link>
            <Link href="/directory">{t('news2.hub.exploreBusinesses')}</Link>
            <Link href="/catalogue">{t('news2.hub.findSuppliers')}</Link>
            <Link href="/list-your-business">{t('news2.hub.register')}</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
