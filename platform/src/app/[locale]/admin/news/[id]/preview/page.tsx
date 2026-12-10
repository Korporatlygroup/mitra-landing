import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ScopedMessages from '@/components/ScopedMessages';
import ArticleView from '@/components/insights/ArticleView';
import { Link } from '@/i18n/navigation';
import { uuidSchema } from '@/lib/schemas';
import { listGovProgrammes } from '@/server/services/gov';
import { adminGetNews, adminInsightDetail, adminNewsTags, type Insight } from '@/server/services/news';
import { requireSession } from '@/server/session';
import '@/app/insights.css';

/** How the saved article will look, with the same layout as the public page. The database returns drafts to editors only. */
export default async function PreviewPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const s = await requireSession({ locale, path: `/admin/news/${id}/preview` });
  const r = await adminGetNews(s.supabase, id);
  if (!r.ok) notFound();
  const d = r.data as Record<string, unknown>;
  const [detail, tags, programmes] = await Promise.all([adminInsightDetail(s.supabase, id), adminNewsTags(s.supabase, id), listGovProgrammes(s.supabase, { limit: 100 })]);
  const ids = detail.ok ? detail.data.programme_ids : [];
  const n = {
    ...(d as unknown as Insight),
    id,
    tags: tags.ok ? tags.data : [],
    saved: false,
    published_at: String(d.publish_at ?? d.created_at ?? d.updated_at),
    business_slug: d.consent_confirmed ? ((d.business_slug as string | null) ?? null) : null,
    programmes: programmes.ok ? programmes.data.filter((p) => ids.includes(p.id)).map((p) => p.slug) : [],
    related: [],
  } satisfies Insight;
  const t = await getTranslations({ locale, namespace: 'news2.hubAdmin' });
  return (
    <ScopedMessages area="news" locale={locale}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="message message-ok" role="status">
          {t('previewNote')}
        </p>
        <Link href={`/admin/news/${id}`} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
          {t('backToEditor')}
        </Link>
        <ArticleView locale={locale} found={{ n, supabase: s.supabase, user: s.user }} preview />
      </div>
    </ScopedMessages>
  );
}
