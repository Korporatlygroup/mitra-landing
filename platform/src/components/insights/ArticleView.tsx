import { getFormatter, getTranslations } from 'next-intl/server';
import { markNewsAction, toggleSaveNewsAction } from '@/app/[locale]/news/actions';
import ProgrammeCard from '@/components/gov/ProgrammeCard';
import SignInGate from '@/components/gov/SignInGate';
import ArticleBody, { headings, placedImages } from '@/components/insights/ArticleBody';
import Cover from '@/components/insights/Cover';
import { Checklist, ReportForm, VideoEmbed } from '@/components/insights/Interactive';
import ProviderConditions from '@/components/insights/ProviderConditions';
import { ArticleBeacon, ShareBar } from '@/components/insights/ShareBar';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { articlePath, coverUrl, photoSource, fileUrl, siteOrigin, templateOf, todayMy } from '@/lib/insights';
import { listPublicProducts } from '@/server/services/biz-products';
import { getListing } from '@/server/services/directory';
import { getGovProgramme, getMatchProfile, listGovProgrammes, listMyGovSaved } from '@/server/services/gov';
import { listMyMemberships } from '@/server/services/orgs';
import { getInsight, getInsightExtra, newsConditions, type Insight, type InsightExtra, type InsightMedia } from '@/server/services/news';
import { getOptionalUser } from '@/server/session';

const KEY = /^[a-z0-9-]{3,100}$/;
const NO_EXTRA: InsightExtra = { cover_alt: null, cover_caption: null, cover_credit: null, video_id: null, event_starts_on: null, event_ends_on: null, event_venue: null, event_organiser: null, event_fee: null, event_url: null, media: [], mark: null };
const https = (u: string | null | undefined) => (u && /^https:\/\//.test(u) ? u : null);

export async function loadArticle(key: string) {
  const { supabase, user } = await getOptionalUser();
  if (!supabase || !KEY.test(key)) return null;
  const r = await getInsight(supabase, key);
  return r.ok ? { n: r.data, supabase, user } : null;
}
type Found = NonNullable<Awaited<ReturnType<typeof loadArticle>>>;

/**
 * One article, laid out by its kind: funding shows the linked programme records and a document checklist, events show date,
 * place and fee, guides get a contents list, featured businesses show their listing. The staff preview renders this too.
 */
export default async function ArticleView({ locale, found, preview = false }: { locale: string; found: { n: Insight; supabase: Found['supabase']; user: { id: string } | null }; preview?: boolean }) {
  const { n, supabase, user } = found;
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const date = (d: string) => fmt.dateTime(new Date(d.length === 10 ? `${d}T00:00:00Z` : d), { dateStyle: 'long', timeZone: d.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });

  const kind = templateOf(n.category);
  const extraResult = await getInsightExtra(supabase, n.id);
  const x = extraResult.ok ? extraResult.data : NO_EXTRA;
  const today = todayMy();
  const conditionsResult = await newsConditions(supabase, [n.id]);
  const conditions = conditionsResult.ok ? (conditionsResult.data[n.id] ?? null) : null;
  // The reader's own business answers, only to show that reader how they compare.
  const myBusiness = conditions && user ? (await listMyMemberships(supabase, user.id)).find((m) => m.org.type === 'business') : null;
  const myProfile = myBusiness ? await getMatchProfile(supabase, myBusiness.org.id) : null;
  const lastDay = x.event_ends_on ?? x.event_starts_on;
  const closed = Boolean(n.deadline_on && n.deadline_on < today);
  const over = Boolean(lastDay && lastDay < today);
  const dated = x.event_starts_on ?? n.deadline_on;
  const ahead = Boolean(dated && !closed && !over);

  // Programme facts are read from the catalogue every time, so a correction there shows here too.
  // Programme detail needs an account: a signed-out reader gets the article and the way to sign in.
  const locked = !user && n.programmes.length > 0;
  // A gated article reached a signed-out reader as a preview only (the database cut it); the rest of the page waits for sign-in.
  const gated = Boolean(n.gated) && !preview;
  const programmes = !locked && n.programmes.length ? await listGovProgrammes(supabase, { limit: 100 }) : null;
  const linked = programmes?.ok ? programmes.data.filter((p) => n.programmes.includes(p.slug)) : [];
  const details = await Promise.all(linked.map((p) => getGovProgramme(supabase, p.slug)));
  const savedProgrammes = user && linked.length ? await listMyGovSaved(supabase) : null;
  const followed = new Set(savedProgrammes?.ok ? savedProgrammes.data.map((s) => s.programme_id) : []);

  const listing = n.business_slug ? await getListing(supabase, n.business_slug) : null;
  const business = listing?.ok ? listing.data : null;
  const products = business && n.business_slug ? (await listPublicProducts(supabase, n.business_slug)).slice(0, 4) : [];

  const images = x.media.filter((m) => m.kind === 'image');
  const files = x.media.filter((m) => m.kind === 'document');
  const placed = placedImages(n.body);
  const figure = (m: InsightMedia) => (
    <figure>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={coverUrl(m.path)!} alt={m.alt ?? ''} loading="lazy" decoding="async" />
      {m.caption || m.credit ? <figcaption>{[m.caption, m.credit ? t('news2.hub.photoBy', { name: m.credit }) : null].filter(Boolean).join(' · ')}</figcaption> : null}
    </figure>
  );
  const contents = kind === 'guide' ? headings(n.body) : [];
  const url = `${siteOrigin()}${articlePath(n)}`;
  const mark = x.mark;
  const loginHref = `/login?next=${encodeURIComponent(`/${locale}/news/${n.slug}`)}`;
  let offset = 0;

  const facts = (rows: [string, string | null][]) => (
    <dl>
      {rows
        .filter((r): r is [string, string] => Boolean(r[1]))
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );

  const markButton = (name: 'useful' | 'remind', value: string, label: string, pressed: boolean, icon: 'check' | 'x' | 'bell') => (
    <form action={markNewsAction}>
      <input type="hidden" name="postId" value={n.id} />
      <input type="hidden" name={name} value={value} />
      <button type="submit" className="btn btn-secondary btn-sm" aria-pressed={pressed}>
        <Icon name={icon} size={16} />
        {label}
      </button>
    </form>
  );

  return (
    <article className="ia">
      {preview ? null : <ArticleBeacon postId={n.id} />}
      <Link href="/news" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
        <Icon name="back" size={16} stroke={2.2} />
        {t('news2.back')}
      </Link>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ia-meta">
          <Link href={`/news?topic=${n.category}`} className="chip-x brand">
            {t(`news2.hub.cat.${n.category}`)}
          </Link>
          <span>{t('news2.published', { date: date(n.published_at) })}</span>
          {n.updated_at.slice(0, 10) > n.published_at.slice(0, 10) ? <span>{t('news2.hub.updated', { date: date(n.updated_at) })}</span> : null}
          <span>{n.publisher ? t('news2.hub.sourceBy', { publisher: n.publisher }) : t('news2.hub.byline')}</span>
          {gated ? null : <span>{t('news2.hub.minRead', { n: Math.max(1, Math.round(n.body.split(/\s+/).length / 200)) })}</span>}
        </div>
        <h1 lang={n.language}>{n.title}</h1>
        <p className="ia-standfirst" lang={n.language}>
          {n.summary}
        </p>
      </header>

      {closed || over ? (
        <p className="message message-error" role="status">
          {t(closed ? 'news2.hub.expired' : 'news2.hub.eventOver', { date: date((closed ? n.deadline_on : lastDay)!) })}
        </p>
      ) : n.deadline_on ? (
        <span className="chip-x gold" style={{ alignSelf: 'flex-start' }}>
          {t('news2.closes', { date: date(n.deadline_on) })}
        </span>
      ) : null}

      <figure className="ia-cover">
        <Cover path={n.cover_path} category={n.category} alt={x.cover_alt ?? ''} eager sizes="(max-width: 800px) 100vw, 64rem" />
        {x.cover_caption || x.cover_credit ? (
          <figcaption>
            {[x.cover_caption, x.cover_credit ? t('news2.hub.photoBy', { name: x.cover_credit }) : null].filter(Boolean).join(' · ')}
            {photoSource(n.slug, x.cover_credit) ? (
              <>
                {' · '}
                <a href={photoSource(n.slug, x.cover_credit)!.source} rel="noopener noreferrer" target="_blank">{t('news2.hub.photoSource')}</a>
                {' ('}
                <a href={photoSource(n.slug, x.cover_credit)!.licence} rel="noopener noreferrer" target="_blank">{photoSource(n.slug, x.cover_credit)!.licenceName}</a>
                {')'}
              </>
            ) : null}
          </figcaption>
        ) : null}
      </figure>

      {kind === 'event' && (x.event_starts_on || x.event_venue || x.event_url) ? (
        <section className="ia-facts" aria-labelledby="facts-h">
          <h2 id="facts-h">{t('news2.hub.glance')}</h2>
          {facts([
            [t('news2.hub.eventDate'), x.event_starts_on ? [date(x.event_starts_on), x.event_ends_on && x.event_ends_on !== x.event_starts_on ? date(x.event_ends_on) : null].filter(Boolean).join(' – ') : null],
            [t('news2.hub.eventVenue'), x.event_venue],
            [t('news2.hub.eventFee'), x.event_fee],
            [t('news2.hub.eventOrganiser'), x.event_organiser],
            [t('news2.hub.closingDate'), n.deadline_on ? date(n.deadline_on) : null],
          ])}
          {https(x.event_url) && !over && !closed ? (
            <a className="btn btn-primary" href={x.event_url!} target="_blank" rel="noopener noreferrer nofollow" data-metric="official_click">
              {t('news2.hub.eventRegister')}
            </a>
          ) : null}
        </section>
      ) : null}
      {conditions ? <ProviderConditions locale={locale} conditions={conditions} sectors={n.sectors} states={n.states} facts={myProfile?.ok ? myProfile.data : null} /> : null}
      {kind === 'announcement' && n.publisher ? (
        <section className="ia-facts">
          {facts([
            [t('news2.hub.announcedBy'), n.publisher],
            [t('news2.hub.announcedOn'), n.source_published_on ? date(n.source_published_on) : null],
          ])}
        </section>
      ) : null}
      {!gated && contents.length > 1 ? (
        <nav className="ia-facts" aria-labelledby="toc-h">
          <h2 id="toc-h">{t('news2.hub.contents')}</h2>
          <ol style={{ margin: 0 }}>
            {contents.map((h) => (
              <li key={h.id}>
                <a href={`#${h.id}`}>{h.title}</a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      <div lang={n.language}>
        <ArticleBody
          text={n.body}
          image={(i) => {
            const m = images[i - 1];
            return m ? figure(m) : null;
          }}
        />
      </div>

      {gated ? <SignInGate locale={locale} next={`/${locale}/news/${n.slug}`} body="readMore" title="readMoreTitle" /> : null}

      {!gated && x.video_id ? <VideoEmbed id={x.video_id} title={n.title} /> : null}

      {!gated && images.some((_, i) => !placed.has(i + 1)) ? (
        <div className="ia-gallery">
          {images.map((m, i) => (placed.has(i + 1) ? null : <div key={m.id}>{figure(m)}</div>))}
        </div>
      ) : null}

      {gated ? null : locked ? (
        <SignInGate locale={locale} next={`/${locale}/news/${n.slug}`} body="articleBody" />
      ) : linked.length ? (
        <section aria-labelledby="linked-h" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 id="linked-h" style={{ margin: 0, fontSize: '1.25rem' }}>
            {t('news2.hub.programmes')}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('news2.hub.programmesNote')}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {linked.map((p) => (
              <ProgrammeCard key={p.id} p={p} locale={locale} signedIn={Boolean(user) && !preview} saved={followed.has(p.id)} />
            ))}
          </ul>
          {details.map((d, i) => {
            const docs = d.ok ? (d.data.data.documents ?? []) : [];
            const terms = d.ok ? (d.data.data.terms ?? []) : [];
            if (!docs.length && !terms.length) return null;
            const start = offset;
            offset += docs.length;
            return (
              <div key={linked[i]!.id} className="ia-facts">
                <h2>{linked[i]!.name}</h2>
                {terms.length ? (
                  <>
                    <h3>{t('news2.hub.requirements')}</h3>
                    <ul>
                      {terms.map((term) => (
                        <li key={term.label} lang="en">
                          <strong>{term.label}:</strong> {term.text}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {docs.length ? (
                  <>
                    <h3>{t('news2.hub.documents')}</h3>
                    <Checklist postId={n.id} items={docs} offset={start} initial={user && !preview ? (mark?.checked ?? []) : null} />
                  </>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : kind === 'funding' ? (
        <p className="ia-facts" style={{ margin: 0 }}>
          {t('news2.hub.notLinked')}
        </p>
      ) : null}

      {!gated && files.length ? (
        <section aria-labelledby="files-h">
          <h2 id="files-h" style={{ fontSize: '1.125rem' }}>
            {t('news2.hub.downloads')}
          </h2>
          <ul className="ia-files">
            {files.map((f) => (
              <li key={f.id}>
                <a href={fileUrl(f.path, `${f.label}.pdf`)!} data-metric="official_click">
                  <Icon name="file" size={16} /> {f.label} (PDF)
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {n.source_url && n.publisher && https(n.source_url) ? (
        <aside className="ia-source" aria-labelledby="src-h">
          <h2 id="src-h">{t('news2.hub.sourceTitle')}</h2>
          <p>
            <strong>{n.publisher}</strong>
            {n.source_published_on ? ` · ${t('news2.published', { date: date(n.source_published_on) })}` : ''}
            {n.retrieved_on ? ` · ${t('news2.retrieved', { date: date(n.retrieved_on) })}` : ''}
          </p>
          <a className="btn btn-secondary btn-sm" href={n.source_url} target="_blank" rel="noopener noreferrer nofollow" data-metric="official_click">
            {t('news2.sourceOpen')}
          </a>
        </aside>
      ) : null}

      {business ? (
        <section className="ia-facts" aria-labelledby="biz-h">
          <h2 id="biz-h">{t('news2.hub.aboutBusiness', { name: business.name })}</h2>
          <p style={{ margin: '0 0 8px' }}>{business.headline}</p>
          {business.description ? <p style={{ whiteSpace: 'pre-line', margin: '0 0 12px' }}>{business.description}</p> : null}
          {business.service_details.length || products.length ? (
            <>
              <h3>{t('news2.hub.businessOffers')}</h3>
              <ul>
                {business.service_details.slice(0, 6).map((s) => (
                  <li key={`s-${s.name}`}>{s.name}</li>
                ))}
                {products.map((p) => (
                  <li key={`p-${p.id}`}>{p.name}</li>
                ))}
              </ul>
            </>
          ) : null}
          <div className="btn-row">
            <Link className="btn btn-primary" href={`/directory/${n.business_slug}`} data-metric="listing_click">
              {t(business.accepting_requests ? 'news2.hub.businessEnquire' : 'news2.hub.visitBusiness')}
            </Link>
          </div>
        </section>
      ) : null}

      <div className="ia-bar">
        {user && !preview ? (
          <form action={toggleSaveNewsAction}>
            <input type="hidden" name="postId" value={n.id} />
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="save" value={n.saved ? '0' : '1'} />
            <button type="submit" className="btn btn-secondary btn-sm" aria-pressed={n.saved}>
              <Icon name="bookmark" size={16} />
              {n.saved ? t('news2.unsave') : t('news2.save')}
            </button>
          </form>
        ) : null}
        {ahead ? (
          <a className="btn btn-secondary btn-sm" href={`/api/v1/insights/calendar/${n.slug}`}>
            <Icon name="calendar" size={16} />
            {t('news2.hub.addCalendar')}
          </a>
        ) : null}
        {ahead && !preview ? (
          user ? (
            markButton('remind', mark?.remind ? '0' : '1', t(mark?.remind ? 'news2.hub.reminding' : 'news2.hub.remind'), Boolean(mark?.remind), 'bell')
          ) : (
            <Link className="btn btn-secondary btn-sm" href={loginHref}>
              <Icon name="bell" size={16} />
              {t('news2.hub.remindSignIn')}
            </Link>
          )
        ) : null}
      </div>
      {ahead && mark?.remind ? <p className="muted" style={{ margin: 0 }}>{t('news2.hub.remindHint')}</p> : null}

      <ShareBar url={url} title={n.title} labels={{ share: t('news2.hub.share'), copy: t('news2.hub.copyLink'), copied: t('news2.hub.copied') }} />

      {preview ? null : (
        <section className="ih-panel" aria-labelledby="fb-h">
          <h2 id="fb-h">{t('news2.hub.feedbackQ')}</h2>
          {user ? (
            <>
              <div className="ia-bar">
                {markButton('useful', mark?.useful === true ? 'clear' : 'yes', t('news2.hub.useful'), mark?.useful === true, 'check')}
                {markButton('useful', mark?.useful === false ? 'clear' : 'no', t('news2.hub.notRelevant'), mark?.useful === false, 'x')}
              </div>
              {mark && mark.useful !== null ? (
                <p className="muted" role="status" style={{ margin: '8px 0 0' }}>
                  {t(mark.useful ? 'news2.hub.feedbackThanks' : 'news2.hub.feedbackHidden')}
                </p>
              ) : null}
              <ReportForm postId={n.id} />
            </>
          ) : (
            <Link href={loginHref}>{t('news2.hub.signInToReport')}</Link>
          )}
        </section>
      )}

      <aside className="ih-band">
        <div>
          <strong>{t('news2.hub.ctaTitle')}</strong>
          <span>{t('news2.hub.ctaBody')}</span>
        </div>
        <div className="btn-row">
          {user ? null : (
            <Link className="btn btn-gold" href="/signup" data-metric="register_click">
              {t('news2.hub.register')}
            </Link>
          )}
          <Link className="btn btn-secondary" href="/business-help">
            {t('news2.hub.findOpportunities')}
          </Link>
          <Link className="btn btn-secondary" href={n.sectors[0] ? `/directory?category=${n.sectors[0]}` : '/directory'} data-metric="listing_click">
            {t('news2.hub.exploreBusinesses')}
          </Link>
          <Link className="btn btn-secondary" href="/catalogue">
            {t('news2.hub.findSuppliers')}
          </Link>
        </div>
      </aside>

      {n.related.length ? (
        <nav aria-labelledby="related-h">
          <div className="ih-h">
            <h2 id="related-h">{t('news2.hub.related')}</h2>
          </div>
          <ul className="ia-rel">
            {n.related.map((r) => (
              <li key={r.slug} className="ncard icard">
                <Cover path={r.cover_path} category={r.category} sizes="(max-width: 639px) 100vw, 16rem" />
                <div className="icard-body">
                  <span className="chip-x brand">{t(`news2.hub.cat.${r.category}`)}</span>
                  <h3>
                    <Link href={`/news/${r.slug}`}>{r.title}</Link>
                  </h3>
                </div>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </article>
  );
}
