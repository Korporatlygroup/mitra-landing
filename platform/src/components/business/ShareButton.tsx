'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import Icon from '@/components/ui/Icon';

/** Shares the public page: the phone's share sheet where there is one, otherwise the address is copied. */
export default function ShareButton({ title }: { title: string }) {
  const t = useTranslations();
  const [note, setNote] = useState<'copied' | 'failed' | null>(null);
  const share = async () => {
    setNote(null);
    const url = window.location.origin + window.location.pathname;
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
        <Icon name="share" size={16} />
        {t('dirx.share')}
      </button>
      <span role="status" className="pf-share-note">
        {note === 'copied' ? t('dirx.copied') : note === 'failed' ? t('dirx.copyFailed') : ''}
      </span>
    </>
  );
}
