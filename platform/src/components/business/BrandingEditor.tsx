'use client';

import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ChangeEvent } from 'react';
import { useRouter } from '@/i18n/navigation';
import { GALLERY_KINDS, type MediaSlotState } from '@/lib/media-kinds';
import ImageCropDialog, { checkPick, PICK_TYPES, type CropSpec } from './ImageCropDialog';

const SPECS: Record<string, CropSpec> = {
  logo: { aspect: 1, maxWidth: 640, format: 'png', allowFit: true, baseName: 'logo' },
  banner: { aspect: 4, maxWidth: 1800, format: 'jpeg', baseName: 'cover' },
  gallery: { aspect: 4 / 3, maxWidth: 1400, format: 'jpeg', baseName: 'photo' },
};
const specOf = (kind: string) => SPECS[kind.startsWith('gallery_') ? 'gallery' : kind]!;
const srcOf = (s: MediaSlotState) => (s.waiting ? s.waiting : s.live && !s.removing ? s.live : null);

function statusOf(s: MediaSlotState): 'waiting' | 'removing' | 'live' | 'none' {
  return s.waiting ? 'waiting' : s.removing ? 'removing' : s.live ? 'live' : 'none';
}

/**
 * Branding and photos for the public page: logo, cover image and up to six gallery photos. Each can be added, cropped, replaced or
 * removed on its own. Uploads are scanned on the server and stay private until INOK approves the listing again; the preview shows
 * what the page will look like once approved.
 */
export default function BrandingEditor({
  orgId,
  name,
  initials,
  logo,
  banner,
  gallery,
  locked,
}: {
  orgId: string;
  name: string;
  initials: string;
  logo: MediaSlotState;
  banner: MediaSlotState;
  /** Always six entries, slot 1 first. */
  gallery: MediaSlotState[];
  locked: boolean;
}) {
  const t = useTranslations('dirx');
  const errors = useTranslations('errors');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string>('logo');
  const [crop, setCrop] = useState<{ kind: string; file: File } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const say = (key: string) => setError(key === 'file_too_large' ? t('tooLarge') : errors.has(key) ? errors(key) : errors('internal'));
  const choose = (kind: string) => {
    target.current = kind;
    setError('');
    setNote('');
    input.current?.click();
  };
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const bad = checkPick(f);
    if (bad === 'type') return setError(t('pickType'));
    if (bad === 'size') return setError(t('pickTooLarge'));
    setCrop({ kind: target.current, file: f });
  };
  const send = async (kind: string, request: () => Promise<Response>, done: string) => {
    setBusy(kind);
    setError('');
    try {
      const body = (await (await request()).json()) as { ok: boolean; errorKey?: string };
      if (!body.ok) return say(body.errorKey ?? 'internal');
      setNote(done);
      router.refresh();
    } catch {
      say('internal');
    } finally {
      setBusy(null);
    }
  };
  const upload = (kind: string, file: File) => {
    setCrop(null);
    const body = new FormData();
    body.set('kind', kind);
    body.set('file', file);
    return send(kind, () => fetch(`/api/v1/orgs/${orgId}/listing-media`, { method: 'POST', body }), t('uploadedLive'));
  };
  const remove = (kind: string) => send(kind, () => fetch(`/api/v1/orgs/${orgId}/listing-media?kind=${kind}`, { method: 'DELETE' }), t('removed'));

  const chip = (s: MediaSlotState) => {
    const st = statusOf(s);
    return st === 'none' ? null : <span className={`chip-x ${st === 'live' ? 'green' : 'gold'}`}>{st === 'waiting' ? t('statusWaiting') : st === 'removing' ? t('statusRemoving') : t('statusLive')}</span>;
  };
  const hasImage = (s: MediaSlotState) => Boolean(srcOf(s)) || s.removing;
  const filled = gallery.filter((g) => Boolean(srcOf(g)));
  const firstFree = gallery.findIndex((g) => !srcOf(g) && !g.removing);
  const tiles = gallery.map((g, i) => ({ g, i })).filter(({ g, i }) => Boolean(srcOf(g)) || g.removing || i === firstFree);
  const bannerSrc = srcOf(banner);
  const logoSrc = srcOf(logo);

  const control = (kind: 'logo' | 'banner', s: MediaSlotState, label: string, hint: string, addLabel: string, changeLabel: string, removeLabel: string) => (
    <div className="brand-row" data-kind={kind} data-busy={busy === kind}>
      <div className="brand-row-text">
        <strong>{label}</strong>
        <span className="mut">{hint}</span>
      </div>
      {chip(s)}
      {locked ? null : (
        <div className="brand-row-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => choose(kind)} disabled={busy !== null} aria-busy={busy === kind}>
            <Camera size={16} aria-hidden="true" />
            {busy === kind ? t('uploading') : srcOf(s) ? changeLabel : addLabel}
          </button>
          {srcOf(s) ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(kind)} disabled={busy !== null} aria-label={removeLabel}>
              <Trash2 size={16} aria-hidden="true" />
              {t('remove')}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );

  return (
    <section className="acard brand" aria-labelledby="brand-h" id="branding">
      <div className="brand-intro">
        <h2 id="brand-h">{t('brandTitle')}</h2>
        <p className="mut">{locked ? t('brandLocked') : t('brandIntro')}</p>
      </div>
      <input ref={input} type="file" accept={PICK_TYPES.join(',')} className="pick-input" tabIndex={-1} aria-hidden="true" onChange={onPick} data-testid="brand-file" />
      <p role="status" className="lm-note">
        {note}
      </p>
      {error ? (
        <p className="message message-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="brand-stage" aria-label={t('previewTitle')}>
        {bannerSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
          <img className="brand-cover" src={`/api/v1/listing-media/${bannerSrc}`} alt={t('bannerAlt', { name })} width={1200} height={300} />
        ) : (
          <div className="brand-cover brand-cover-empty" aria-hidden="true" />
        )}
        <div className="brand-id">
          {logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
            <img className="brand-logo" src={`/api/v1/listing-media/${logoSrc}`} alt={t('logoAlt', { name })} width={96} height={96} />
          ) : (
            <span className="brand-logo" aria-hidden="true">
              {initials}
            </span>
          )}
          <strong className="brand-name">{name}</strong>
        </div>
      </div>

      <div className="brand-rows">
        {control('banner', banner, t('banner'), t('coverNote'), t('addCover'), t('changeCover'), t('removeItem', { item: t('banner') }))}
        {control('logo', logo, t('logo'), t('logoNote'), t('addLogo'), t('changeLogo'), t('removeItem', { item: t('logo') }))}
      </div>

      <div className="brand-gallery" id="gallery" aria-labelledby="gal-h">
        <div className="pf-card-head">
          <h3 id="gal-h">{t('galleryTitle')}</h3>
          <span className="mut">{t('galleryHint', { n: GALLERY_KINDS.length })}</span>
        </div>
        {filled.length === 0 && !gallery.some((g) => g.removing) ? <p className="mut">{t('galleryEmpty')}</p> : null}
        <ul className="brand-tiles">
          {tiles.map(({ g, i }) => {
            const kind = GALLERY_KINDS[i]!;
            const src = srcOf(g);
            return (
              <li key={kind} className="brand-tile" data-kind={kind} data-busy={busy === kind}>
                {src ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
                    <img src={`/api/v1/listing-media/${src}`} alt={t('galleryAlt', { name, n: i + 1 })} width={320} height={240} loading="lazy" />
                    <span className="brand-tile-chip">{chip(g)}</span>
                    {locked ? null : (
                      <span className="brand-tile-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => choose(kind)} disabled={busy !== null} aria-label={`${t('replacePhoto')}: ${t('photoN', { n: i + 1 })}`}>
                          {busy === kind ? t('uploading') : t('replacePhoto')}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => remove(kind)} disabled={busy !== null} aria-label={t('removeItem', { item: t('photoN', { n: i + 1 }) })}>
                          <Trash2 size={16} aria-hidden="true" />
                          <span className="sr">{t('remove')}</span>
                        </button>
                      </span>
                    )}
                  </>
                ) : hasImage(g) ? (
                  <span className="brand-tile-empty">
                    {chip(g)}
                    <span className="mut">{t('photoN', { n: i + 1 })}</span>
                  </span>
                ) : locked ? null : (
                  <button type="button" className="brand-tile-add" onClick={() => choose(kind)} disabled={busy !== null} aria-busy={busy === kind}>
                    <ImagePlus size={24} aria-hidden="true" />
                    <span>{busy === kind ? t('uploading') : t('addPhoto')}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {crop ? <ImageCropDialog file={crop.file} spec={specOf(crop.kind)} title={`${t('cropTitle')}: ${crop.kind === 'logo' ? t('logo') : crop.kind === 'banner' ? t('banner') : t('photoN', { n: Number(crop.kind.slice(8)) })}`} onCancel={() => setCrop(null)} onDone={(f) => upload(crop.kind, f)} /> : null}
    </section>
  );
}
