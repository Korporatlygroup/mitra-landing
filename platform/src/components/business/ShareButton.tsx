'use client';

import { Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

/** Shares the public page: the phone's share sheet where there is one, otherwise the address is copied. */
export default function ShareButton({ title, path }: { title: string; path?: string }) {
  const t = useTranslations();
  const [note, setNote] = useState<'copied' | 'failed' | null>(null);
  const share = async () => {
    setNote(null);
    const url = window.location.origin + (path ?? window.location.pathname);
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      setNote('copied');
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error).name !== 'AbortError') setNote('failed');
    }
  };
  return (
    <>
      <button type="button" className="btn btn-secondary pf-share" onClick={share}>
        <Share2 size={16} aria-hidden="true" />
        {t('dirx.share')}
      </button>
      <span role="status" className="pf-share-note">
        {note === 'copied' ? t('dirx.copied') : note === 'failed' ? t('dirx.copyFailed') : ''}
      </span>
    </>
  );
}
