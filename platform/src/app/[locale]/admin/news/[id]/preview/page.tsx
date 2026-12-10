import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ArticleBody from '@/components/insights/ArticleBody';
import { Link } from '@/i18n/navigation';
import { coverUrl } from '@/lib/insights';
import { uuidSchema } from '@/lib/schemas';
import { adminGetNews } from '@/server/services/news';
import { requireSession } from '@/server/session';

/** How the saved article will read. The database returns drafts only to people who may edit content. */
export default async function PreviewPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const s = await requireSession({ locale, path: `/admin/news/${id}/preview` });
  const r = await adminGetNews(s.supabase, id);
  if (!r.ok) notFound();
  const d = r.data as Record<string, unknown>;
  const t = await getTranslations({ locale, namespace: 'news2.hubAdmin' });
  const cover = coverUrl(d.cover_path as string | null);
  return (
    <article style={{ maxWidth: '48rem', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p className="message message-ok" role="status">{t('previewNote')}</p>
      <Link href={`/admin/news/${id}`} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
        {t('backToEditor')}
      </Link>
      <h1 style={{ margin: 0 }} lang={String(d.language)}>{String(d.title)}</h1>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" width={1200} height={630} style={{ width: '100%', height: 'auto', borderRadius: 14 }} />
      ) : null}
      <div className="card" style={{ padding: 24 }} lang={String(d.language)}>
        <p style={{ fontWeight: 600 }}>{String(d.summary)}</p>
        <ArticleBody text={String(d.body)} />
      </div>
      {d.source_url ? <p className="muted">{String(d.publisher)}: {String(d.source_url)}</p> : null}
    </article>
  );
}
