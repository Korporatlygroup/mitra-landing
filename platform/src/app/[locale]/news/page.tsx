import { getFormatter, getTranslations } from 'next-intl/server';
import { hreflangLanguages } from '@/lib/alternates';
import BulletinPrefs from '@/components/workspace/BulletinPrefs';
import Cover from '@/components/insights/Cover';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { catName } from '@/lib/category';
import { isInsightSector } from '@/lib/insights-links';
import { recommend, siteOrigin, todayMy, type Feedback, type Reason, type ReaderProfile } from '@/lib/insights';
import { getOptionalUser } from '@/server/session';
import { getMatchProfile } from '@/server/services/gov';
import {
  cardMeta, newsConditions, getNewsPrefs, listNews, myNewsMarks, searchInsights, trendingInsights, upcomingInsights,
  NEWS_CATEGORIES, NEWS_PAGE, NEWS_TAGS, type CardMeta, type NewsCategory, type NewsItem, type NewsTag, type UpcomingItem,
} from '@/server/services/news';
import { getBusinessProfile, listCategories } from '@/server/services/verification';
import { getWorkspace } from '@/server/workspace';
import LatestOpportunities from '@/components/opportunities/LatestOpportunities';
import { followTopicAction, toggleSaveNewsAction } from './actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'news2' });
  const url = `${siteOrigin()}/${locale}/news`;
  return {
    title: t('title'),
    description: t('hub.metaDescription'),
    robots: { index: true, follow: true },
    alternates: { canonical: url, languages: hreflangLanguages(`/news`) },
    openGraph: { type: 'website', url, title: t('title'), description: t('hub.metaDescription'), siteName: 'INOK' },
  };
}

const TAG_LABEL = { equipment: 'topicEquipment', financing: 'topicFinancing', trade_fairs: 'topicTradeFairs', ai_adoption: 'topicAi', international: 'topicInternational' } as const;
const REASON_LABEL: Record<Reason, string> = { industry: 'rIndustry', state: 'rState', interest: 'rInterest', market: 'rMarket', followed: 'rFollowed', conditions: 'rConditions', check: 'rCheck' };
/** Which followable preference each topic chip stands for. */
const FOLLOW_KEY: Record<string, 'grants' | 'training' | 'deadlines' | 'community' | NewsTag> = {
  grants: 'grants', training: 'training', deadlines: 'deadlines', community: 'community', news: 'community', policy: 'community', guides: 'community', stories: 'community',
  equipment: 'equipment', financing: 'financing', trade_fairs: 'trade_fairs', ai_digital: 'ai_adoption', ai_adoption: 'ai_adoption', export: 'international', sourcing: 'international', international: 'international',
};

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
  const [prefs, marks] = user ? await Promise.all([getNewsPrefs(supabase), myNewsMarks(supabase)]) : [null, null];
  const mine = marks?.ok ? marks.data : [];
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
      facts: m ?? undefined,
    };
  }
  const personal = Boolean(reader && (reader.sectors.length || reader.state || reader.interests.length || reader.follows.length));
  // The reader's own answers only order or hide what that reader sees; they never touch eligibility.
  const feedback: Feedback = { hidden: new Set(mine.filter((m) => m.useful === false).map((m) => m.post_id)), liked: new Set(mine.filter((m) => m.useful).map((m) => m.category)) };

  const q = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  // Set by "Read related guides" (food and drink, agriculture): keeps posts for that sector plus general posts.
  const sector = isInsightSector(sp.sector) ? sp.sector : null;
  const raw = typeof sp.topic === 'string' ? sp.topic : '';
  const topics: readonly string[] = [...new Set<string>([...NEWS_CATEGORIES, ...NEWS_TAGS])];
  const topic: string = raw === 'calendar' || (raw === 'saved' && user) || (raw === 'for-you' && personal) || topics.includes(raw) ? raw : personal && !raw && !q && !sector ? 'for-you' : 'all';
  const page = Math.max(1, Math.min(80, Number(typeof sp.page === 'string' ? sp.page : '1') || 1));

  let data: { total: number; items: NewsItem[] } = { total: 0, items: [] };
  const reasons = new Map<string, Reason[]>();
  const latest = await listNews(supabase, { limit: 50 });
  const listed = latest.ok ? latest.data.items : [];
  // A finished event is over even without a closing date.
  const listedMeta = listed.length ? await cardMeta(supabase, listed.map((n) => n.id)) : null;
  const conditions = listed.length ? await newsConditions(supabase, listed.map((n) => n.id)) : null;
  const recent = listed.map((n) => {
    const e = listedMeta?.ok ? listedMeta.data[n.id] : undefined;
    const last = e?.event_ends_on ?? e?.event_starts_on;
    return { ...n, over: Boolean(last && last < todayMy()), conditions: conditions?.ok ? (conditions.data[n.id] ?? null) : null };
  });
  if (q) {
    const found = await searchInsights(supabase, q, null);
    data = { total: found.ok ? found.data.length : 0, items: found.ok ? found.data : [] };
  } else if (topic === 'for-you' && reader) {
    const ranked = recommend(recent, reader, todayMy(), feedback);
    for (const r of ranked) reasons.set(r.item.id, r.reasons);
    data = { total: ranked.length, items: ranked.slice((page - 1) * NEWS_PAGE, page * NEWS_PAGE).map((r) => r.item) };
  } else if (topic !== 'calendar') {
    const res = await listNews(supabase, { category: topics.includes(topic) ? (topic as NewsCategory | NewsTag) : null, sector, savedOnly: topic === 'saved', page });
    if (res.ok) data = res.data;
  }
  const pages = Math.max(1, Math.ceil(data.total / NEWS_PAGE));

  const front = page === 1 && !q && (topic === 'all' || topic === 'for-you');
  const open = (n: NewsItem & { over?: boolean }) => !n.over && (!n.deadline_on || n.deadline_on >= todayMy());
  // The lead is the editors' open featured story when there is one, otherwise the first of the list.
  const featured = front && topic === 'all' ? recent.find((n) => n.featured && open(n)) : undefined;
  // A closed call never leads while there is something open to show.
  const lead = front ? (featured ?? data.items.find(open) ?? data.items[0]) : undefined;
  const side = lead ? data.items.filter((n) => n.id !== lead.id).slice(0, 4) : [];
  const shownAbove = new Set([lead?.id, ...side.map((n) => n.id)]);
  const rest = data.items.filter((n) => !shownAbove.has(n.id));

  const ids = [...new Set([...data.items.map((n) => n.id), ...(lead ? [lead.id] : [])])];
  const [upcoming, trending, meta] = await Promise.all([
    upcomingInsights(supabase, null, topic === 'calendar' ? 60 : 5),
    trendingInsights(supabase, null, 4),
    ids.length ? cardMeta(supabase, ids) : Promise.resolve(null),
  ]);
  const extra: CardMeta = meta?.ok ? meta.data : {};
  const reminders = mine.filter((m) => m.remind && m.on && m.on >= todayMy());

  const href = (tp: string, p = 1) => `/news?topic=${tp}${sector ? `&sector=${sector}` : ''}${p > 1 ? `&page=${p}` : ''}`;
  const day = (d: string) => fmt.dateTime(new Date(d), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  const plain = (d: string) => fmt.dateTime(new Date(`${d}T00:00:00Z`), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const topicLabel = (k: string) => (k in TAG_LABEL ? t(`news2.${TAG_LABEL[k as keyof typeof TAG_LABEL]}`) : t(`news2.hub.cat.${k as NewsCategory}`));
  const chips = [
    ...(personal ? [{ key: 'for-you', label: t('news2.chipFor') }] : []),
    { key: 'all', label: t('news2.chipAll') },
    { key: 'calendar', label: t('news2.hub.calendar') },
    ...(user ? [{ key: 'saved', label: t('news2.chipSaved') }] : []),
    ...topics.map((k) => ({ key: k, label: topicLabel(k) })),
  ];
  // The first topics are always visible; the rest sit behind "More topics" (opened when one of them is selected).
  const FIRST = new Set(['for-you', 'all', 'calendar', 'saved', 'grants', 'financing', 'training', 'trade_fairs', 'export', 'policy', 'news', 'deadlines']);
  const secondary = new Set(chips.map((c) => c.key).filter((k) => !FIRST.has(k)));
  const chip = (c: { key: string; label: string }) => (
    <Link key={c.key} href={href(c.key)} className="fchip" aria-current={!q && topic === c.key ? 'true' : undefined}>
      {c.label}
    </Link>
  );
  const followKey = topics.includes(topic) ? FOLLOW_KEY[topic] : undefined;
  const following = Boolean(followKey && prefs?.ok && prefs.data[followKey]);

  // Outside the ranked view, a followed topic is still labelled (also for people without a business).
  const why = (n: NewsItem): Reason[] => reasons.get(n.id) ?? (n.tags?.some((k) => prefs?.ok && prefs.data[k]) ? ['followed'] : []);
  const whyLabel = (r: Reason) => t(r === 'followed' ? 'news2.followed' : `news2.hub.${REASON_LABEL[r]}`);
  const chipsFor = (n: NewsItem) => (
    <div className="meta">
      <span className="chip-x brand">{t(`news2.hub.cat.${n.category}`)}</span>
      {why(n).map((r) => (
        <span key={r} className="chip-x green">
          {whyLabel(r)}
        </span>
      ))}
      <span>{[n.publisher, day(n.published_at), ...n.states].filter(Boolean).join(' · ')}</span>
    </div>
  );
  const dated = (n: NewsItem) => {
    const starts = extra[n.id]?.event_starts_on;
    if (starts) return <span className="chip-x gold">{t('news2.hub.eventOn', { date: plain(starts) })}</span>;
    if (!n.deadline_on) return <span />;
    return <span className={`chip-x ${open(n) ? 'gold' : ''}`}>{open(n) ? t('news2.closes', { date: plain(n.deadline_on) }) : t('news2.hub.closed')}</span>;
  };
  const save = (n: NewsItem) =>
    user ? (
      <form action={toggleSaveNewsAction}>
        <input type="hidden" name="postId" value={n.id} />
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="save" value={n.saved ? '0' : '1'} />
        <button type="submit" className="btn btn-ghost btn-sm" aria-pressed={n.saved} aria-label={t(n.saved ? 'news2.unsaveAria' : 'news2.saveAria', { title: n.title })}>
          <Icon name="bookmark" size={16} />
          {n.saved ? t('news2.unsave') : t('news2.save')}
        </button>
      </form>
    ) : null;

  const card = (n: NewsItem) => (
    <article key={n.id} className="ncard icard icard-row">
      <Cover path={n.cover_path} category={n.category} />
      <div className="icard-body">
        {chipsFor(n)}
        <h3 lang={n.language}>
          <Link href={`/news/${n.slug}`}>{n.title}</Link>
        </h3>
        <p lang={n.language}>{n.summary}</p>
        <div className="icard-foot">
          {dated(n)}
          {save(n)}
        </div>
      </div>
    </article>
  );

  const upcomingItems = upcoming.ok ? upcoming.data : [];
  const dates = (items: UpcomingItem[]) => (
    <ul className="ih-dates">
      {items.map((d) => {
        const when = new Date(`${d.on}T00:00:00Z`);
        return (
          <li key={d.slug}>
            <span className="date-block" aria-hidden="true">
              <strong>{fmt.dateTime(when, { day: 'numeric', timeZone: 'UTC' })}</strong>
              <small>{fmt.dateTime(when, { month: 'short', timeZone: 'UTC' })}</small>
            </span>
            <span>
              <Link href={`/news/${d.slug}`} lang={d.language} aria-label={t(d.event ? 'news2.hub.eventAria' : 'news2.deadlineAria', { title: d.title, date: plain(d.on) })}>
                {d.title}
              </Link>
              <small>{d.event ? [t('news2.hub.event'), d.venue].filter(Boolean).join(' · ') : t('news2.hub.closingDate')}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
  const months = new Map<string, UpcomingItem[]>();
  if (topic === 'calendar') for (const d of upcomingItems) months.set(d.on.slice(0, 7), [...(months.get(d.on.slice(0, 7)) ?? []), d]);
  const listTitle = q ? t('news2.hub.results', { count: data.total, q }) : topic === 'saved' ? t('news2.chipSaved') : topics.includes(topic) ? topicLabel(topic) : t('news2.hub.more');

  return (
    <div className="ih wide">
      <header className="ih-hero">
        <p className="ih-eyebrow">INOK</p>
        <h1>{t('news2.title')}</h1>
        <p className="ih-sub">{personal && sectorName && reader?.state ? t('news2.subFor', { category: sectorName, state: reader.state }) : t('news2.subPublic')}</p>
        <form role="search" method="get" className="ih-search">
          <input id="insight-q" name="q" type="search" minLength={2} maxLength={80} defaultValue={q} aria-label={t('news2.hub.searchLabel')} placeholder={t('news2.hub.searchLabel')} />
          <button type="submit" className="btn btn-gold">
            {t('news2.hub.search')}
          </button>
        </form>
      </header>

      <nav aria-label={t('news2.filters')} className="ih-topics">
        {chips.filter((c) => !secondary.has(c.key)).map(chip)}
        <details className="ih-more" open={secondary.has(topic) && !q}>
          <summary className="fchip">{t('news2.hub.moreTopics')}</summary>
          <div className="ih-more-list">{chips.filter((c) => secondary.has(c.key)).map(chip)}</div>
        </details>
      </nav>
      {sector ? (
        <p className="muted" data-testid="sector-filter">
          {t('reg.guides.filtered', { sector: t(`reg.guides.sectorName.${sector}`) })}{' '}
          <Link href="/news">{t('reg.guides.clear')}</Link>
        </p>
      ) : null}

      {lead ? (
        <section aria-labelledby="lead-h">
          <div className="ih-h">
            <h2 id="lead-h">{topic === 'for-you' ? t('news2.hub.forYou') : featured ? t('news2.hub.featured') : t('news2.hub.latest')}</h2>
            {topic === 'for-you' && ws?.org ? <Link href={`/business-help/find?org=${ws.org.id}`}>{t('news2.hub.manageInterests')}</Link> : null}
          </div>
          <div className="ih-lead">
            <article className="ncard icard icard-big">
              <Cover path={lead.cover_path} category={lead.category} eager sizes="(max-width: 899px) 100vw, 46rem" />
              <div className="icard-body">
                {chipsFor(lead)}
                <h2 lang={lead.language}>
                  <Link href={`/news/${lead.slug}`}>{lead.title}</Link>
                </h2>
                <p lang={lead.language}>{lead.summary}</p>
                <div className="icard-foot">
                  {dated(lead)}
                  <span className="btn-row">
                    {save(lead)}
                    <Link className="btn btn-primary btn-sm" href={`/news/${lead.slug}`} aria-label={`${t('news2.read')}: ${lead.title}`}>
                      {t('news2.read')}
                    </Link>
                  </span>
                </div>
              </div>
            </article>
            {side.length ? (
              <div className="ih-latest">
                {featured ? <h3 className="ih-latest-h">{t('news2.hub.latest')}</h3> : null}
                <ul className="ih-side">
                  {side.map((n) => (
                    <li key={n.id}>
                      <Cover path={n.cover_path} category={n.category} sizes="7rem" />
                      <article>
                        <small className="ih-side-meta">{[t(`news2.hub.cat.${n.category}`), ...(open(n) ? [] : [t('news2.hub.closed')]), ...why(n).map(whyLabel)].join(' · ')}</small>
                        <Link href={`/news/${n.slug}`} lang={n.language}>
                          {n.title}
                        </Link>
                        <small>{[n.publisher, day(n.published_at)].filter(Boolean).join(' · ')}</small>
                      </article>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="ih-columns">
        <div style={{ minWidth: 0 }}>
          {topic === 'calendar' ? (
            <>
              <div className="ih-h">
                <h2>{t('news2.hub.comingUp')}</h2>
              </div>
              {months.size ? (
                [...months].map(([month, items]) => (
                  <section key={month} className="ih-panel" style={{ marginBottom: 16 }}>
                    <h2>{fmt.dateTime(new Date(`${month}-01T00:00:00Z`), { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
                    {dates(items)}
                  </section>
                ))
              ) : (
                <p className="mut">{t('news2.hub.comingUpEmpty')}</p>
              )}
            </>
          ) : (
            <>
              {q || topic === 'saved' || followKey || rest.length ? (
                <div className="ih-h">
                  <h2>{listTitle}</h2>
                  {followKey && !q ? (
                    user ? (
                      <form action={followTopicAction}>
                        <input type="hidden" name="topic" value={followKey} />
                        <input type="hidden" name="follow" value={following ? '0' : '1'} />
                        <button type="submit" className={`btn btn-sm ${following ? 'btn-secondary' : 'btn-primary'}`} aria-pressed={following}>
                          <Icon name={following ? 'check' : 'plus'} size={16} />
                          {t(following ? 'news2.hub.following' : 'news2.hub.follow')}
                        </button>
                      </form>
                    ) : (
                      <Link className="btn btn-secondary btn-sm" href={`/login?next=${encodeURIComponent(`/${locale}/news?topic=${topic}`)}`}>
                        {t('news2.hub.followSignIn')}
                      </Link>
                    )
                  ) : null}
                </div>
              ) : null}
              {data.items.length === 0 && !lead ? (
                <div className="empty">
                  <strong>{t(q ? 'news2.noMatch' : 'news2.empty')}</strong>
                  <span className="mut">{q ? t('news2.noMatchBody') : topic === 'saved' ? t('news2.emptySaved') : t('news2.emptyBody')}</span>
                  {q ? (
                    <Link href="/news" className="btn btn-secondary btn-sm">
                      {t('news2.noMatchClear')}
                    </Link>
                  ) : null}
                </div>
              ) : (
                <div className="ih-grid">{(lead ? rest : data.items).map(card)}</div>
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
            </>
          )}
        </div>

        <aside className="ih-rail">
          {reminders.length ? (
            <div className="ih-panel">
              <h2>{t('news2.hub.yourReminders')}</h2>
              <ul className="ih-dates">
                {reminders.slice(0, 5).map((m) => (
                  <li key={m.post_id}>
                    <span>
                      <Link href={`/news/${m.slug}`}>{m.title}</Link>
                      <small>{plain(m.on!)}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {topic !== 'calendar' ? (
            <div className="ih-panel">
              <h2>{t('news2.hub.comingUp')}</h2>
              {upcomingItems.length ? dates(upcomingItems) : <p className="mut" style={{ margin: 0 }}>{t('news2.hub.comingUpEmpty')}</p>}
              <p style={{ margin: '10px 0 0' }}>
                <Link href={href('calendar')}>{t('news2.hub.seeCalendar')}</Link>
              </p>
            </div>
          ) : null}
          {trending.ok && trending.data.length ? (
            <div className="ih-panel">
              <h2>{t('news2.hub.mostRead')}</h2>
              <ol className="ih-rank">
                {trending.data.map((x) => (
                  <li key={x.slug}>
                    <Link href={`/news/${x.slug}`} lang={x.language}>
                      {x.title}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {prefs?.ok ? (
            // Remounts when a topic is followed from the list, so the switches stay true.
            <BulletinPrefs key={JSON.stringify(prefs.data)} initial={prefs.data} />
          ) : (
            <div className="ih-panel">
              <h2>{t('news2.signInCta')}</h2>
              <p className="mut" style={{ margin: '0 0 12px' }}>{t('news2.signInBody')}</p>
              <Link className="btn btn-secondary btn-sm" href={`/login?next=${encodeURIComponent(`/${locale}/news`)}`}>
                {t('news2.signIn')}
              </Link>
            </div>
          )}
          <div className="ih-panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 style={{ marginBottom: 0 }}>{t('news2.hub.nextTitle')}</h2>
            <Link href="/business-help">{t('news2.hub.findOpportunities')}</Link>
            <Link href="/directory">{t('news2.hub.exploreBusinesses')}</Link>
            <Link href="/catalogue">{t('news2.hub.findSuppliers')}</Link>
          </div>
        </aside>
      </div>

      {user ? null : (
        <div className="ih-band">
          <div>
            <strong>{t('news2.hub.ctaTitle')}</strong>
            <span>{t('news2.hub.ctaBody')}</span>
          </div>
          <Link className="btn btn-gold" href="/signup">
            {t('news2.hub.register')}
          </Link>
        </div>
      )}
      {!q && topic !== 'saved' ? <LatestOpportunities locale={locale} count={3} /> : null}
    </div>
  );
}
