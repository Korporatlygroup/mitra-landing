import { getTranslations } from 'next-intl/server';
import { addArticleMediaAction, removeArticleMediaAction, resolveReportAction } from '@/app/[locale]/admin/news/actions';
import ActionForm from '@/components/ActionForm';
import ImagePicker from '@/components/admin/ImagePicker';
import { coverUrl, fileUrl } from '@/lib/insights';
import type { Result } from '@/server/services/result';
import type { InsightMedia, NewsFeedback } from '@/server/services/news';

/** Below the article form: its extra pictures and documents, what readers answered, and what they reported as wrong. */
export default async function ArticleExtras({ locale, postId, media, feedback }: { locale: string; postId: string; media: InsightMedia[]; feedback: Result<NewsFeedback> }) {
  const t = await getTranslations({ locale, namespace: 'news2.hubAdmin' });
  const h = await getTranslations({ locale, namespace: 'news2.hub' });
  let picture = 0;
  const reasons = { outdated: 'rOutdated', incorrect: 'rIncorrect', broken_link: 'rBroken', other: 'rOther' } as const;
  const field = (id: string, name: string, label: string, max: number, required = false) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} type="text" maxLength={max} required={required} />
    </div>
  );
  return (
    <section style={{ maxWidth: '46rem', display: 'flex', flexDirection: 'column', gap: 12 }} aria-labelledby="media-h">
      <h2 id="media-h" style={{ marginBottom: 0 }}>
        {t('media')}
      </h2>
      <p className="hint">{t('rights')}</p>
      {media.length === 0 ? <p className="hint">{t('noMedia')}</p> : null}
      {media.map((m) => {
        const n = m.kind === 'image' ? ++picture : 0;
        return (
          <div key={m.id} className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }} data-media={m.kind}>
            {m.kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverUrl(m.path)!} alt={m.alt ?? ''} width={96} height={72} style={{ objectFit: 'cover', borderRadius: 8 }} />
            ) : (
              <a href={fileUrl(m.path)!} target="_blank" rel="noopener">
                {m.label}
              </a>
            )}
            <span style={{ flex: 1, minWidth: '12rem' }}>
              <strong>{m.kind === 'image' ? m.alt : 'PDF'}</strong>
              {m.kind === 'image' ? <span className="hint" style={{ display: 'block' }}>{t('insertHint', { n })}</span> : null}
            </span>
            <form action={removeArticleMediaAction}>
              <input type="hidden" name="post" value={postId} />
              <input type="hidden" name="media" value={m.id} />
              <button type="submit" className="btn btn-danger btn-sm" aria-label={`${t('remove')}: ${m.alt ?? m.label}`}>
                {t('remove')}
              </button>
            </form>
          </div>
        );
      })}
      <details className="card" style={{ padding: 14 }}>
        <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 700 }}>{t('addImage')}</summary>
        <ActionForm action={addArticleMediaAction} submitLabel={t('upload')} variant="secondary">
          <input type="hidden" name="post" value={postId} />
          <input type="hidden" name="kind" value="image" />
          <ImagePicker id="media-image" name="file" label={t('imageFile')} required />
          {field('media-alt', 'alt', t('alt'), 200, true)}
          {field('media-caption', 'caption', t('caption'), 200)}
          {field('media-credit', 'credit', t('credit'), 160)}
        </ActionForm>
      </details>
      <details className="card" style={{ padding: 14 }}>
        <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 700 }}>{t('addDocument')}</summary>
        <ActionForm action={addArticleMediaAction} submitLabel={t('upload')} variant="secondary">
          <input type="hidden" name="post" value={postId} />
          <input type="hidden" name="kind" value="document" />
          <div className="field">
            <label htmlFor="media-doc">{t('docFile')}</label>
            <input id="media-doc" name="file" type="file" accept="application/pdf" required />
          </div>
          {field('media-label', 'label', t('docLabel'), 120, true)}
        </ActionForm>
      </details>
      {feedback.ok ? (
        <div>
          <h2>{t('feedback')}</h2>
          <p>{t('feedbackCounts', { useful: feedback.data.useful, no: feedback.data.not_relevant })}</p>
          <h3>{t('reports')}</h3>
          {feedback.data.reports.length === 0 ? <p className="hint">{t('noReports')}</p> : null}
          {feedback.data.reports.map((r) => (
            <div key={r.id} className="card" style={{ padding: 14, marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <span style={{ flex: 1, minWidth: '12rem' }}>
                <strong>{h(reasons[r.reason as keyof typeof reasons] ?? 'rOther')}</strong>
                {r.detail ? <span style={{ display: 'block', whiteSpace: 'pre-line' }}>{r.detail}</span> : null}
              </span>
              <form action={resolveReportAction}>
                <input type="hidden" name="report" value={r.id} />
                <button type="submit" className="btn btn-secondary btn-sm">
                  {t('resolve')}
                </button>
              </form>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
