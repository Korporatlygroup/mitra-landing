import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import NewsEditor, { type EditorPost } from '@/components/admin/NewsEditor';
import { Link } from '@/i18n/navigation';
import { catName } from '@/lib/category';
import SocialKit from '@/components/insights/SocialKit';
import ArticleExtras from '@/components/admin/ArticleExtras';
import MatchingPreview from '@/components/admin/MatchingPreview';
import { MARKETS } from '@/lib/gov-relevance';
import { socialKit } from '@/lib/insights';
import { pageTitle } from '@/lib/metadata';
import { MY_STATES, uuidSchema } from '@/lib/schemas';
import { adminGetNews, adminInsightDetail, adminNewsConditions, adminNewsFeedback, adminNewsTags, getInsightExtra, NEWS_CATEGORIES, type InsightMedia } from '@/server/services/news';
import { getRolePermissions } from '@/server/services/orgs';
import { listCategories } from '@/server/services/verification';
import { requireSession } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'news2.admin.title');
}

// Product names are the same in every language.
const BRANDS: Record<string, string> = { linkedin: 'LinkedIn', facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp' };

const toLocalInput = (iso: unknown) => {
  if (typeof iso !== 'string') return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const my = new Date(d.getTime() + 8 * 3600000); // Malaysia time, as typed by staff
  return my.toISOString().slice(0, 16);
};

export default async function AdminNewsPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const isNew = id === 'new';
  if (!isNew && !uuidSchema.safeParse(id).success) notFound();
  const s = await requireSession({ locale, path: `/admin/news/${id}` });
  const t = await getTranslations({ locale });
  const mine = s.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(s.supabase, mine.role) : new Set<string>();
  if (!perms.has('content:edit')) {
    return (
      <p className="message message-error" role="alert">
        {t('news2.admin.noAccess')}
      </p>
    );
  }
  const canPublish = perms.has('programme:publish');
  const cats = await listCategories(s.supabase);
  const names = new Intl.DisplayNames([locale], { type: 'region' });
  let post: EditorPost = { id: null, version: null, title: '', summary: '', body: '', category: 'grants', language: 'en', deadline_on: '', publish_at: '', source_url: '', publisher: '', source_published_on: '', retrieved_on: '', sectors: [], states: [], status: 'new' };
  const detail = await adminInsightDetail(s.supabase, isNew ? '00000000-0000-0000-0000-000000000000' : id);
  const info = detail.ok ? detail.data : { programme_ids: [], programmes: [], history: [], stats: [] };
  let slug = '';
  let media: InsightMedia[] = [];
  if (!isNew) {
    const r = await adminGetNews(s.supabase, id);
    if (!r.ok) notFound();
    const d = r.data as Record<string, unknown>;
    const tags = await adminNewsTags(s.supabase, id);
    post = {
      id,
      version: Number(d.version),
      title: String(d.title ?? ''),
      summary: String(d.summary ?? ''),
      body: String(d.body ?? ''),
      category: d.category as EditorPost['category'],
      language: d.language as EditorPost['language'],
      deadline_on: typeof d.deadline_on === 'string' ? d.deadline_on : '',
      publish_at: toLocalInput(d.publish_at),
      source_url: typeof d.source_url === 'string' ? d.source_url : '',
      publisher: typeof d.publisher === 'string' ? d.publisher : '',
      source_published_on: typeof d.source_published_on === 'string' ? d.source_published_on : '',
      retrieved_on: typeof d.retrieved_on === 'string' ? d.retrieved_on : '',
      sectors: (d.sectors as string[]) ?? [],
      states: (d.states as string[]) ?? [],
      tags: tags.ok ? tags.data : [],
      keywords: (d.keywords as string[]) ?? [],
      markets: (d.markets as string[]) ?? [],
      featured: Boolean(d.featured),
      social_summary: typeof d.social_summary === 'string' ? d.social_summary : '',
      business_slug: typeof d.business_slug === 'string' ? d.business_slug : '',
      consent_confirmed: Boolean(d.consent_confirmed),
      cover_path: typeof d.cover_path === 'string' ? d.cover_path : '',
      programme_ids: info.programme_ids,
      status: d.status as EditorPost['status'],
    };
    slug = String(d.slug ?? '');
    const c = await adminNewsConditions(s.supabase, id);
    if (c.ok) {
      post = { ...post, conditions: c.data.conditions, notify_matches: c.data.notify };
    }
    const x = await getInsightExtra(s.supabase, id);
    if (x.ok) {
      media = x.data.media;
      post = {
        ...post,
        cover_alt: x.data.cover_alt ?? '', cover_caption: x.data.cover_caption ?? '', cover_credit: x.data.cover_credit ?? '',
        video_url: x.data.video_id ? `https://www.youtube.com/watch?v=${x.data.video_id}` : '',
        event_starts_on: x.data.event_starts_on ?? '', event_ends_on: x.data.event_ends_on ?? '', event_venue: x.data.event_venue ?? '',
        event_organiser: x.data.event_organiser ?? '', event_fee: x.data.event_fee ?? '', event_url: x.data.event_url ?? '',
      };
    }
  }
  return (
    <>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <PageHeader title={isNew ? t('news2.admin.newPost') : post.title} />
          {typeof sp.error === 'string' && /^[a-z_]{3,40}$/.test(sp.error) && t.has(`errors.${sp.error}`) ? (
            <p className="message message-error" role="alert">
              {t('news2.hubAdmin.partlySaved')} {t(`errors.${sp.error}`)}
            </p>
          ) : null}
          {sp.saved ? (
            <p className="message message-ok" role="status">
              {t('news2.admin.saved')}
            </p>
          ) : null}
        </div>
        <div className="btn-row">
          <Link href="/admin/news" className="btn btn-secondary btn-sm">
            {t('news2.admin.title')}
          </Link>
          {post.id ? (
            <Link href={`/admin/news/${post.id}/preview`} className="btn btn-secondary btn-sm">
              {t('news2.admin.preview')}
            </Link>
          ) : null}
        </div>
      </div>
      <NewsEditor
        post={post}
        categories={NEWS_CATEGORIES.map((c) => ({ value: c, label: t(`news2.hub.cat.${c}`) }))}
        programmes={info.programmes}
        markets={MARKETS.map((m) => ({ value: m, label: names.of(m) ?? m }))}
        canPublish={canPublish}
        states={[...MY_STATES]}
        sectorLabels={cats.map((c) => ({ slug: c.slug, label: catName(locale, c) }))}
      />
      {post.id ? <MatchingPreview locale={locale} postId={post.id} /> : null}
      {post.id ? <ArticleExtras locale={locale} postId={post.id} media={media} feedback={await adminNewsFeedback(s.supabase, post.id)} /> : null}
      {post.status === 'published' ? <SocialKit locale={locale} kit={socialKit({ ...post, slug, keywords: post.keywords ?? [] })} cover={post.cover_path ?? ''} /> : null}
      {info.stats.length ? (
        <section style={{ maxWidth: '46rem' }}>
          <h2>{t('news2.hubAdmin.stats')}</h2>
          <p className="hint">{t('news2.hubAdmin.statsHint')}</p>
          <ul>
            {info.stats.map((x) => (
              <li key={`${x.metric}-${x.source}`}>
                {t(`news2.hubAdmin.metric.${x.metric}`)} · {BRANDS[x.source] ?? t(`news2.hubAdmin.source.${x.source}`)}: <strong>{x.total}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {info.history.length ? (
        <section style={{ maxWidth: '46rem' }}>
          <h2>{t('news2.hubAdmin.history')}</h2>
          <ul>
            {info.history.map((h, i) => (
              <li key={i}>
                {t.has(`news2.hubAdmin.action.${h.action.replace('news.', '')}`) ? t(`news2.hubAdmin.action.${h.action.replace('news.', '')}`) : h.action} · {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(h.at))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
