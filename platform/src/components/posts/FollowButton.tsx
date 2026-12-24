'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { followBusinessAction } from '@/app/[locale]/posts/actions';
import Icon from '@/components/ui/Icon';
import { useSignIn } from './useSignIn';
import './posts.css';

/** Follow / unfollow a business. The change shows at once and is put back if the server refuses it. */
export default function FollowButton({ slug, initial, followers, signedIn, showCount = false, small = false }: { slug: string; initial: boolean; followers: number; signedIn: boolean; showCount?: boolean; small?: boolean }) {
  const t = useTranslations('social');
  const te = useTranslations('errors');
  const signIn = useSignIn();
  const [state, setState] = useState({ on: initial, n: followers });
  const [seen, setSeen] = useState({ initial, followers });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Fresh figures from the server replace what is shown (adjusted during render, not in an effect).
  if (seen.initial !== initial || seen.followers !== followers) {
    setSeen({ initial, followers });
    setState({ on: initial, n: followers });
  }

  const toggle = async () => {
    if (!signedIn) return signIn.go();
    const before = state;
    const on = !before.on;
    setState({ on, n: Math.max(0, before.n + (on ? 1 : -1)) });
    setBusy(true);
    setError(null);
    const r = await followBusinessAction(slug, on).catch(() => ({ ok: false as const, errorKey: 'internal' }));
    setBusy(false);
    if (r.ok) return;
    setState(before);
    if (r.errorKey === 'unauthenticated') signIn.go();
    else setError(te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
  };

  return (
    <span className="follow">
      <button type="button" className={`btn ${state.on ? 'btn-secondary' : 'btn-primary'}${small ? ' btn-sm' : ''} follow-btn`} onClick={toggle} disabled={busy} aria-pressed={state.on} data-testid="follow-button">
        <Icon name={state.on ? 'check' : 'plus'} size={16} />
        {state.on ? t('following') : t('follow')}
      </button>
      {showCount ? (
        <span className="mut follow-count" data-testid="follower-count">
          {t('followers', { n: state.n })}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="post-error">
          {error}
        </span>
      ) : null}
    </span>
  );
}
