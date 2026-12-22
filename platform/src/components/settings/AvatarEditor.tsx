'use client';

import { Camera, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ChangeEvent } from 'react';
import ImageCropDialog, { checkPick, PICK_TYPES } from '@/components/business/ImageCropDialog';
import { useRouter } from '@/i18n/navigation';

/**
 * The signed-in person's own profile picture. It is personal: separate from the business logo, shown only to this person, and never on
 * the public business page. Choose, crop (round frame), upload (checked and scanned on the server), replace or remove.
 */
export default function AvatarEditor({ initials, hasAvatar }: { initials: string; hasAvatar: boolean }) {
  const t = useTranslations('dirx');
  const errors = useTranslations('errors');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [has, setHas] = useState(hasAvatar);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const say = (key: string) => setError(key === 'file_too_large' ? t('tooLarge') : errors.has(key) ? errors(key) : errors('internal'));

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    setNote('');
    setError('');
    if (!f) return;
    const bad = checkPick(f);
    if (bad === 'type') return setError(t('pickType'));
    if (bad === 'size') return setError(t('pickTooLarge'));
    setFile(f);
  };
  const send = async (request: () => Promise<Response>, done: string, nowHas: boolean) => {
    setBusy(true);
    setError('');
    try {
      const body = (await (await request()).json()) as { ok: boolean; errorKey?: string };
      if (!body.ok) return say(body.errorKey ?? 'internal');
      setHas(nowHas);
      setVersion((v) => v + 1);
      setNote(done);
      router.refresh();
    } catch {
      say('internal');
    } finally {
      setBusy(false);
    }
  };
  const upload = (cropped: File) => {
    setFile(null);
    const body = new FormData();
    body.set('file', cropped);
    return send(() => fetch('/api/v1/me/avatar', { method: 'POST', body }), t('avatarSaved'), true);
  };
  const remove = () => send(() => fetch('/api/v1/me/avatar', { method: 'DELETE' }), t('avatarRemoved'), false);

  return (
    <section className="acard avatar-card" aria-labelledby="avatar-h" data-testid="avatar-card">
      <div className="avatar-pic">
        {has ? (
          // eslint-disable-next-line @next/next/no-img-element -- the signed-in person's own picture behind an authorising route
          <img src={`/api/v1/me/avatar?v=${version}`} alt={t('avatarAlt')} width={88} height={88} />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </div>
      <div className="avatar-body">
        <h2 id="avatar-h">{t('avatarTitle')}</h2>
        <p className="mut">{t('avatarHint')}</p>
        <input ref={input} type="file" accept={PICK_TYPES.join(',')} className="pick-input" tabIndex={-1} aria-hidden="true" onChange={onPick} data-testid="avatar-file" />
        <div className="brand-row-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()} disabled={busy} aria-busy={busy}>
            <Camera size={16} aria-hidden="true" />
            {busy ? t('uploading') : has ? t('avatarChange') : t('avatarAdd')}
          </button>
          {has ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={remove} disabled={busy}>
              <Trash2 size={16} aria-hidden="true" />
              {t('avatarRemove')}
            </button>
          ) : null}
        </div>
        <p role="status" className="lm-note">
          {note}
        </p>
        {error ? (
          <p className="message message-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {file ? <ImageCropDialog file={file} spec={{ aspect: 1, maxWidth: 512, format: 'jpeg', round: true, baseName: 'avatar' }} title={t('avatarTitle')} onCancel={() => setFile(null)} onDone={upload} /> : null}
    </section>
  );
}
