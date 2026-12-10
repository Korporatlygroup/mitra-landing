import { getTranslations } from 'next-intl/server';
import { previewMatchingAction } from '@/app/[locale]/admin/news/actions';

/**
 * How many registered businesses the saved article would reach. Counts only: no business name, id or answer is shown.
 * The action refuses anyone without the content permission.
 */
export default async function MatchingPreview({ locale, postId }: { locale: string; postId: string }) {
  const result = await previewMatchingAction(postId);
  if (!result) return null;
  const { saved, counts: p } = result;
  const t = await getTranslations({ locale, namespace: 'gov' });
  const d = saved.distribution;
  const missing = Object.entries(p.missing).sort((a, b) => b[1] - a[1]);
  return (
    <section style={{ maxWidth: '46rem' }} aria-labelledby="preview-h">
      <h2 id="preview-h">{t('cond.previewTitle')}</h2>
      <p className="hint">{t('cond.previewHint')}</p>
      {saved.effective && !saved.conditions ? <p className="hint">{t('cond.fromProgramme')}</p> : null}
      <dl className="cond-counts">
        {(
          [
            ['cMatch', p.matched],
            ['cIncomplete', p.incomplete],
            ['cNoMatch', p.notMatched],
          ] as const
        ).map(([k, n]) => (
          <div key={k} data-count={k}>
            <dt>{t(`cond.${k}`)}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">{t('cond.totals', { total: p.total, email: p.emailReady })}</p>
      {missing.length ? (
        <>
          <h3>{t('cond.missingTitle')}</h3>
          <ul>
            {missing.map(([f, n]) => (
              <li key={f}>
                {t(`cond.field.${f}`)}: {n}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="hint">{d ? t('cond.announced', { n: d.notices }) : t('cond.notAnnounced')}</p>
    </section>
  );
}
