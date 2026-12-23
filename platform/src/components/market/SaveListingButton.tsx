'use client';

import { Heart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useOptimistic, useState, useTransition } from 'react';
import { saveListingAction } from '@/app/[locale]/marketplace/actions';
import { Link } from '@/i18n/navigation';

/**
 * Saves a listing for later (private to the signed-in person). Signed-out visitors are sent to sign in and come back to the same page.
 * The heart changes at once and is put back with a message if the save fails.
 */
export default function SaveListingButton({ id, name, saved, signedIn, returnPath, variant = 'icon' }: { id: string; name: string; saved: boolean; signedIn: boolean; returnPath: string; variant?: 'icon' | 'button' }) {
  const t = useTranslations('mkt.save');
  const te = useTranslations('errors');
  const locale = useLocale();
  const [state, setState] = useState(saved);
  const [optimistic, setOptimistic] = useOptimistic(state);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const label = optimistic ? t('remove', { name }) : t('save', { name });

  if (!signedIn) {
    return (
      <Link className={variant === 'icon' ? 'mk-save' : 'btn btn-secondary'} href={`/login?next=${encodeURIComponent(`/${locale}${returnPath}`)}`} aria-label={t('signIn', { name })} title={t('signInShort')}>
        <Heart size={18} aria-hidden="true" />
        {variant === 'button' ? <span>{t('saveShort')}</span> : null}
      </Link>
    );
  }
  const toggle = () => {
    const next = !optimistic;
    setError('');
    start(async () => {
      setOptimistic(next);
      const r = await saveListingAction(id, next);
      if (r.ok) setState(next);
      else setError(te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
    });
  };
  return (
    <>
      <button type="button" className={variant === 'icon' ? 'mk-save' : 'btn btn-secondary'} aria-pressed={optimistic} aria-label={label} title={label} onClick={toggle} disabled={pending} data-saved={optimistic ? 'true' : 'false'}>
        <Heart size={18} aria-hidden="true" fill={optimistic ? 'currentColor' : 'none'} />
        {variant === 'button' ? <span>{optimistic ? t('savedShort') : t('saveShort')}</span> : null}
      </button>
      <span className="sr" role="status" aria-live="polite">
        {error || (optimistic ? t('nowSaved', { name }) : '')}
      </span>
      {error ? (
        <span className="mk-save-error" role="alert">
          {error}
        </span>
      ) : null}
    </>
  );
}
