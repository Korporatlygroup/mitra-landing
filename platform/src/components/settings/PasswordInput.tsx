'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

/** Password field with a Show / Hide control (keeps the autocomplete and length rules of the plain field). */
export default function PasswordInput({ id, name, label, hint }: { id: string; name: string; label: string; hint?: string }) {
  const t = useTranslations('uiNav.settings');
  const [show, setShow] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint ? (
        <p id={hintId} className="hint">
          {hint}
        </p>
      ) : null}
      <div className="pw-wrap">
        <input id={id} name={name} type={show ? 'text' : 'password'} required autoComplete="new-password" minLength={10} maxLength={72} aria-describedby={hintId} />
        <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)} aria-pressed={show}>
          {show ? t('hidePassword') : t('showPassword')}
        </button>
      </div>
    </div>
  );
}
