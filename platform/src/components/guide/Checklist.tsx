import { getTranslations } from 'next-intl/server';
import StatusBadge, { type BadgeTone } from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import type { Checklist, ChecklistItem, ChecklistStatus } from '@/lib/guides/checklist';

const TONE: Record<ChecklistStatus, BadgeTone> = { not_started: 'neutral', in_progress: 'gold', completed: 'green', pending_review: 'brand', changes_required: 'red', locked: 'neutral' };

/**
 * Getting Started. Native <details>: open while a required step is open or something needs changes, one line once all required steps are done.
 * Progress counts required steps only; optional steps never block anything.
 */
export default async function ChecklistPanel({ locale, list, quickLabelWhenNew }: { locale: string; list: Checklist; quickLabelWhenNew?: boolean }) {
  const t = await getTranslations({ locale, namespace: 'checklist' });
  const d = await getTranslations({ locale, namespace: 'deals' });
  const open = !list.complete;
  const nextKey = list.required.find((i) => i.status !== 'completed')?.key;

  const row = (i: ChecklistItem, n: number | null) => {
    const label = i.key === 'basics' && i.status === 'not_started' && quickLabelWhenNew ? d('quick.homeAction') : t(i.status === 'changes_required' ? 'fix' : i.status === 'completed' ? 'view' : `item.${i.key}.action`);
    return (
      <li key={i.key} className={i.status === 'completed' ? 'is-done' : i.key === nextKey ? 'is-next' : undefined} data-status={i.status}>
        <span className="biz-step-n" aria-hidden="true">{i.status === 'completed' ? <Icon name="check" size={16} stroke={3} /> : (n ?? '·')}</span>
        <span className="biz-step-text">
          <strong>{t(`item.${i.key}.title`)}</strong>
          <span className="mut">{t(`item.${i.key}.text`)}</span>
          {i.note ? <span className="mut">{t(`note.${i.note}`)}</span> : null}
        </span>
        <StatusBadge label={t(`status.${i.status}`)} tone={TONE[i.status]} />
        {i.href && i.status !== 'completed' ? (
          <Link href={i.href} className={`btn btn-sm ${i.key === nextKey ? 'btn-primary' : 'btn-secondary'}`}>
            {label}
            <span className="sr">: {t(`item.${i.key}.title`)}</span>
          </Link>
        ) : null}
      </li>
    );
  };

  return (
    <section className="acard biz-setup" aria-labelledby="gs-h" data-checklist={list.complete ? 'complete' : 'open'}>
      <details open={open || list.needsChanges}>
        <summary className="biz-setup-head">
          <span>
            <h2 id="gs-h" style={{ display: 'inline' }}>{t('title')}</h2>
            <span className="mut" style={{ display: 'block' }}>{list.complete ? t('allDone') : t('intro')}</span>
          </span>
          <span className="biz-setup-progress">
            <span className="acard-bar" role="progressbar" aria-label={t('title')} aria-valuemin={0} aria-valuemax={list.total} aria-valuenow={list.done}>
              <i style={{ width: `${(list.done / list.total) * 100}%` }} />
            </span>
            <span>{t('progress', { done: list.done, total: list.total })}</span>
          </span>
        </summary>
        <h3 className="biz-h2">{t('required')}</h3>
        <ol className="biz-steps">{list.required.map((i, k) => row(i, k + 1))}</ol>
        <h3 className="biz-h2">{t('optional')}</h3>
        <ul className="biz-steps">{list.optional.map((i) => row(i, null))}</ul>
      </details>
    </section>
  );
}
