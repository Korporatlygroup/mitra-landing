'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type ChangeEvent } from 'react';
import { useRouter } from '@/i18n/navigation';

const MAX = 5 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export interface MediaSlot {
  /** The image shown on the public page now. */
  live?: string;
  /** A newer upload waiting for approval. */
  waiting?: string;
  /** The live image is to be removed at the next approval. */
  removing: boolean;
}

function Slot({ orgId, kind, slot, locked, onDone }: { orgId: string; kind: 'logo' | 'banner'; slot: MediaSlot; locked: boolean; onDone: (note: string) => void }) {
  const t = useTranslations('dirx');
  const errors = useTranslations('errors');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const say = (key: string) => setError(key === 'file_too_large' ? t('tooLarge') : errors.has(key) ? errors(key) : errors('internal'));

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setError('');
    setFile(null);
    setPreview(null);
    if (!f) return;
    if (!TYPES.includes(f.type)) return say('file_type_not_allowed');
    if (f.size > MAX) return say('file_too_large');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const send = async (request: () => Promise<Response>, done: string) => {
    setBusy(true);
    setError('');
    try {
      const body = (await (await request()).json()) as { ok: boolean; errorKey?: string };
      if (!body.ok) return say(body.errorKey ?? 'internal');
      setFile(null);
      setPreview(null);
      onDone(done);
    } catch {
      say('internal');
    } finally {
      setBusy(false);
    }
  };
  const upload = () => {
    const body = new FormData();
    body.set('kind', kind);
    body.set('file', file!);
    return send(() => fetch(`/api/v1/orgs/${orgId}/listing-media`, { method: 'POST', body }), t('uploaded'));
  };
  const remove = () => send(() => fetch(`/api/v1/orgs/${orgId}/listing-media?kind=${kind}`, { method: 'DELETE' }), t('removed'));

  const shown = preview ?? (slot.waiting ? `/api/v1/listing-media/${slot.waiting}` : slot.live && !slot.removing ? `/api/v1/listing-media/${slot.live}` : null);
  const status = slot.waiting ? t('waiting') : slot.removing ? t('willRemove') : slot.live ? t('live') : t('noImage');
  const label = kind === 'logo' ? t('logo') : t('banner');
  return (
    <div className={`lm-slot lm-${kind}`} data-kind={kind}>
      <h3>{label}</h3>
      <div className="lm-frame">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview or private bucket behind an authorising route
          <img src={shown} alt={label} />
        ) : (
          <span className="mut">{t('noImage')}</span>
        )}
      </div>
      <p className="lm-status">{status}</p>
      {locked ? null : (
        <>
          <label htmlFor={`lm-${kind}`}>{t('choose')}</label>
          <input id={`lm-${kind}`} type="file" accept={TYPES.join(',')} onChange={pick} disabled={busy} aria-describedby={`lm-${kind}-hint`} />
          <p className="hint" id={`lm-${kind}-hint`}>
            {kind === 'logo' ? t('logoHint') : t('bannerHint')}
          </p>
          <div className="lm-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={upload} disabled={!file || busy} aria-busy={busy}>
              {busy && file ? t('uploading') : t('upload')}
            </button>
            {slot.waiting || (slot.live && !slot.removing) ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={remove} disabled={busy} aria-label={`${t('remove')}: ${label}`}>
                {t('remove')}
              </button>
            ) : null}
          </div>
        </>
      )}
      {error ? (
        <p className="message message-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Logo and cover image of the public profile: choose, preview, upload (checked and scanned on the server), replace or remove. */
export default function ListingMediaEditor({ orgId, logo, banner, locked }: { orgId: string; logo: MediaSlot; banner: MediaSlot; locked: boolean }) {
  const t = useTranslations('dirx');
  const router = useRouter();
  const [note, setNote] = useState('');
  const done = (text: string) => {
    setNote(text);
    router.refresh();
  };
  return (
    <section className="acard lm" aria-labelledby="lm-h">
      <h2 id="lm-h">{t('mediaTitle')}</h2>
      <p className="mut">{locked ? t('mediaUnderReview') : t('mediaIntro')}</p>
      <p role="status" className="lm-note">
        {note}
      </p>
      <div className="lm-slots">
        <Slot orgId={orgId} kind="logo" slot={logo} locked={locked} onDone={done} />
        <Slot orgId={orgId} kind="banner" slot={banner} locked={locked} onDone={done} />
      </div>
    </section>
  );
}
