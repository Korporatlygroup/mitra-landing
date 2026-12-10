import { getFormatter, getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import ProgrammeCard from '@/components/gov/ProgrammeCard';
import ArticleBody from '@/components/insights/ArticleBody';
import { ArticleBeacon, ShareBar } from '@/components/insights/ShareBar';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { articlePath, coverUrl, siteOrigin } from '@/lib/insights';
import { listGovProgrammes } from '@/server/services/gov';
import { getInsight } from '@/server/services/news';
import { getOptionalUser } from '@/server/session';
import { toggleSaveNewsAction } from '../actions';

const KEY = /^[a-z0-9-]{3,100}$/;

async function load(key: string) {
  const { supabase, user } = await getOptionalUser();
  if (!supabase || !KEY.test(key)) return null;
  const r = await getInsight(supabase, key);
  return r.ok ? { n: r.data, supabase, user } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const found = await load((await params).id);
  if (!found) return {};
  const { n } = found;
  const url = `${siteOrigin()}${articlePath(n)}`;
  const description = (n.social_summary || n.summary).slice(0, 200);
  const image = coverUrl(n.cover_path) ?? `${siteOrigin()}/brand/inok-mark.png`;
  return {
    title: n.title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { type: 'article', url, title: n.title, description, siteName: 'INOK', images: [image], publishedTime: n.published_at, modifiedTime: n.updated_at },
    twitter: { card: n.cover_path ? 'summary_large_image' : 'summary', title: n.title, description, images: [image] },
  };
}

export default async function NewsPostPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const found = await load(id);
  if (!found) notFound();
  const { n, supabase, user } = found;
  // Old links used the record id.
  if (id !== n.slug) permanentRedirect(`/${locale}/news/${n.slug}`);
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const date = (d: string) => fmt.dateTime(new Date(d.length === 10 ? `${d}T00:00:00Z` : d), { dateStyle: 'long', timeZone: d.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });

  // Today in Malaysia.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
  const expired = Boolean(n.deadline_on && n.deadline_on < today);
  // Programme facts are read from the catalogue every time, so a correction there shows here too.
  const programmes = n.programmes.length ? await listGovProgrammes(supabase, { limit: 100 }) : null;
  const linked = programmes?.ok ? programmes.data.filter((p) => n.programmes.includes(p.slug)) : [];
  const url = `${siteOrigin()}${articlePath(n)}`;
  const cover = coverUrl(n.cover_path);
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: n.title,
    description: n.summary,
    inLanguage: n.language,
    datePublished: n.published_at,
    dateModified: n.updated_at,
    mainEntityOfPage: url,
    ...(cover ? { image: [cover] } : {}),
    author: { '@type': 'Organization', name: 'INOK' },
    publisher: { '@type': 'Organization', name: 'INOK', url: siteOrigin() },
    ...(n.source_url ? { citation: n.source_url } : {}),
  };

  return (
    <article className="wide" style={{ maxWidth: '48rem', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <ArticleBeacon postId={n.id} />
      <Link href="/news" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
        <Icon name="back" size={16} stroke={2.2} />
        {t('news2.back')}
      </Link>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="meta" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', alignItems: 'center', color: 'var(--muted)', fontSize: '0.8125rem' }}>
          <Link href={`/news?topic=${n.category}`} className="chip-x brand">
            {t(`news2.hub.cat.${n.category}`)}
          </Link>
          <span>{t('news2.published', { date: date(n.published_at) })}</span>
          {n.updated_at.slice(0, 10) > n.published_at.slice(0, 10) ? <span>{t('news2.hub.updated', { date: date(n.updated_at) })}</span> : null}
          <span>{t('news2.hub.byline')}</span>
        </div>
        <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2.125rem)', lineHeight: 1.25 }} lang={n.language}>
          {n.title}
        </h1>
      </header>

      {expired ? (
        <p className="message message-error" role="status">
          {t('news2.hub.expired', { date: date(n.deadline_on!) })}
        </p>
      ) : n.deadline_on ? (
        <span className="chip-x gold" style={{ alignSelf: 'flex-start' }}>
          {t('news2.closes', { date: date(n.deadline_on) })}
        </span>
      ) : null}

      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" width={1200} height={630} style={{ width: '100%', height: 'auto', borderRadius: 14 }} />
      ) : null}

      <div className="card" style={{ padding: 'clamp(18px, 3vw, 32px)' }} lang={n.language}>
        <p style={{ margin: '0 0 14px', fontSize: '1.0625rem', fontWeight: 600, lineHeight: 1.55 }}>{n.summary}</p>
        <ArticleBody text={n.body} />
      </div>

      {n.source_url && n.publisher && /^https:\/\//.test(n.source_url) ? (
        <p className="muted" style={{ margin: 0, fontSize: '0.9375rem' }}>
          {t('news2.sourceLine', { publisher: n.publisher, date: n.source_published_on ? date(n.source_published_on) : '-' })}{' '}
          <a href={n.source_url} target="_blank" rel="noopener noreferrer nofollow" data-metric="official_click">
            {t('news2.sourceOpen')}
          </a>
          {n.retrieved_on ? ` · ${t('news2.retrieved', { date: date(n.retrieved_on) })}` : ''}
        </p>
      ) : null}

      <ShareBar url={url} title={n.title} labels={{ share: t('news2.hub.share'), copy: t('news2.hub.copyLink'), copied: t('news2.hub.copied') }} />

      {user ? (
        <form action={toggleSaveNewsAction}>
          <input type="hidden" name="postId" value={n.id} />
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="save" value={n.saved ? '0' : '1'} />
          <button type="submit" className="btn btn-secondary" aria-pressed={n.saved}>
            <Icon name="bookmark" size={18} />
            {n.saved ? t('news2.unsave') : t('news2.save')}
          </button>
        </form>
      ) : null}

      {linked.length ? (
        <section aria-labelledby="linked-h" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 id="linked-h" style={{ margin: 0, fontSize: '1.25rem' }}>
            {t('news2.hub.programmes')}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('news2.hub.programmesNote')}
          </p>
          {linked.map((p) => (
            <ProgrammeCard key={p.id} p={p} locale={locale} />
          ))}
        </section>
      ) : null}

      {n.business_slug ? (
        <p className="card" style={{ margin: 0, padding: 18 }}>
          <Link href={`/directory/${n.business_slug}`} data-metric="listing_click">
            {t('news2.hub.visitBusiness')}
          </Link>
        </p>
      ) : null}

      <aside className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ fontSize: '1.0625rem' }}>{t('news2.hub.ctaTitle')}</strong>
        <span className="muted">{t('news2.hub.ctaBody')}</span>
        <div className="btn-row">
          {user ? null : (
            <Link className="btn btn-primary" href="/signup" data-metric="register_click">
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
          <h2 id="related-h" style={{ fontSize: '1.125rem' }}>
            {t('news2.hub.related')}
          </h2>
          <ul>
            {n.related.map((r) => (
              <li key={r.slug}>
                <Link href={`/news/${r.slug}`}>{r.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </article>
  );
}
