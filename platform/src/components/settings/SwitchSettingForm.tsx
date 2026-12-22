'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, SubmitButton, useRestoringAction } from '@/components/ActionForm';
import type { FormState } from '@/lib/form-state';

/**
 * One on/off setting as a switch row (shadcn Switch pattern). The Save button only appears once the switch differs from the stored
 * value ("Not saved yet"), and the result is announced after saving.
 */
export default function SwitchSettingForm({
  action,
  id,
  name,
  title,
  description,
  saved,
  hidden,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  id: string;
  name: string;
  title: string;
  description: string;
  saved: boolean;
  hidden?: Record<string, string>;
}) {
  const t = useTranslations('uiNav.settings');
  const [checked, setChecked] = useState(saved);
  const [state, formAction, ref] = useRestoringAction(action, false);
  const dirty = checked !== saved;
  return (
    <form ref={ref} action={formAction} className="sw-form">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div className="sw-row">
        <div className="sw-text">
          <label htmlFor={id}>
            <strong>{title}</strong>
          </label>
          <small>{description}</small>
        </div>
        <div className="sw-ctl">
          {dirty ? <span className="sw-unsaved">{t('unsaved')}</span> : null}
          <span className="sw">
            <input id={id} name={name} type="checkbox" role="switch" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span aria-hidden="true" />
          </span>
          {dirty ? <SubmitButton variant="secondary">{t('saveChange')}</SubmitButton> : null}
        </div>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
