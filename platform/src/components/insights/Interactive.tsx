'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';
import { reportNewsAction, saveChecklistAction } from '@/app/[locale]/news/actions';
import ActionForm from '@/components/ActionForm';

/** Nothing is requested from YouTube until the reader presses play, and then only from its no-cookie address. */
export function VideoEmbed({ id, title }: { id: string; title: string }) {
  const t = useTranslations('news2.hub');
  const [on, setOn] = useState(false);
  return (
    <div className="ia-video">
      {on ? (
        <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" onClick={() => setOn(true)}>
          <svg width="52" height="52" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
            <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10 8l6 4-6 4z" />
          </svg>
          {t('playVideo')}
          <small>{t('videoNote')}</small>
        </button>
      )}
    </div>
  );
}

/**
 * Ticks for "which papers do I already have". Signed in: kept with the account. Visitor: kept in this browser only.
 * `offset` numbers the items across several programmes in one article.
 */
export function Checklist({ postId, items, offset, initial }: { postId: string; items: string[]; offset: number; initial: number[] | null }) {
  const t = useTranslations('news2.hub');
  const key = `inok-checklist-${postId}`;
  const [checked, setChecked] = useState<number[]>(initial ?? []);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  useEffect(() => {
    if (initial) return;
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(kept)) setChecked(kept.filter((n): n is number => typeof n === 'number'));
    } catch {
      /* storage is unavailable: the list still works for this visit */
    }
  }, [initial, key]);

  const toggle = (n: number) => {
    // Read the stored list so that two programmes on one article do not overwrite each other.
    let base = checked;
    if (!initial) {
      try {
        base = JSON.parse(localStorage.getItem(key) ?? '[]') as number[];
      } catch {
        base = checked;
      }
    }
    const next = base.includes(n) ? base.filter((x) => x !== n) : [...base, n];
    setChecked(next);
    setFailed(false);
    if (initial) start(async () => setFailed(!(await saveChecklistAction(postId, next)).ok));
    else
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* see above */
      }
  };

  return (
    <>
      <ul className="ia-check">
        {items.map((item, i) => (
          <li key={item}>
            <label>
              <input type="checkbox" checked={checked.includes(offset + i)} onChange={() => toggle(offset + i)} />
              <span lang="en">{item}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.8125rem' }} role="status">
        {failed ? t('checklistError') : t(initial ? 'checklistSaved' : 'checklistLocal')}
      </p>
    </>
  );
}

export function ReportForm({ postId }: { postId: string }) {
  const t = useTranslations('news2.hub');
  return (
    <details>
      <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 600 }}>{t('report')}</summary>
      <ActionForm action={reportNewsAction} submitLabel={t('reportSend')} variant="secondary">
        <input type="hidden" name="postId" value={postId} />
        <div className="field">
          <label htmlFor="rep-reason">{t('reportReason')}</label>
          <select id="rep-reason" name="reason" defaultValue="outdated">
            <option value="outdated">{t('rOutdated')}</option>
            <option value="incorrect">{t('rIncorrect')}</option>
            <option value="broken_link">{t('rBroken')}</option>
            <option value="other">{t('rOther')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="rep-detail">{t('reportDetail')}</label>
          <textarea id="rep-detail" name="detail" rows={3} maxLength={600} />
        </div>
      </ActionForm>
    </details>
  );
}
