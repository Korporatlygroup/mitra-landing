'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, SubmitButton, useRestoringAction } from '@/components/ActionForm';
import type { EmailPreferences } from '@/lib/email-preferences';
import type { FormState } from '@/lib/form-state';

/** Which optional emails to get and how often. In-app notifications are not affected. Save appears once something differs from the stored choice. */
export default function EmailPreferencesForm({ action, saved, locale }: { action: (prev: FormState, formData: FormData) => Promise<FormState>; saved: EmailPreferences; locale: string }) {
  const t = useTranslations('emailPrefs');
  const s = useTranslations('uiNav.settings');
  const [v, setV] = useState(saved);
  const [state, formAction, ref] = useRestoringAction(action, false);
  const dirty = (Object.keys(saved) as (keyof EmailPreferences)[]).some((k) => v[k] !== saved[k]);
  return (
    <form ref={ref} action={formAction} className="sw-form" id="email-preferences">
      <input type="hidden" name="locale" value={locale} />
      <p style={{ margin: 0 }}>{t('intro')}</p>
      {(['activity', 'messages', 'programmes'] as const).map((k) => (
        <div className="sw-row" key={k}>
          <div className="sw-text">
            <label htmlFor={`email-${k}`}>
              <strong>{t(`${k}.title`)}</strong>
            </label>
            <small>{t(`${k}.text`)}</small>
          </div>
          <div className="sw-ctl">
            <span className="sw">
              <input id={`email-${k}`} name={k} type="checkbox" role="switch" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
              <span aria-hidden="true" />
            </span>
          </div>
        </div>
      ))}
      <div className="sw-row">
        <div className="sw-text">
          <label htmlFor="email-frequency">
            <strong>{t('frequency.title')}</strong>
          </label>
          <small>{t('frequency.text')}</small>
        </div>
        <div className="sw-ctl">
          <select id="email-frequency" name="frequency" value={v.frequency} disabled={!v.activity && !v.messages} onChange={(e) => setV({ ...v, frequency: e.target.value as EmailPreferences['frequency'] })}>
            <option value="daily">{t('frequency.daily')}</option>
            <option value="weekly">{t('frequency.weekly')}</option>
          </select>
          {!v.activity && !v.messages ? <input type="hidden" name="frequency" value={v.frequency} /> : null}
        </div>
      </div>
      <small>{t('always')}</small>
      {dirty ? (
        <div className="sw-ctl">
          <span className="sw-unsaved">{s('unsaved')}</span>
          <SubmitButton variant="secondary">{s('saveChange')}</SubmitButton>
        </div>
      ) : null}
      <FormMessage state={state} />
    </form>
  );
}
