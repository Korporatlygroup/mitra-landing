'use client';

import { ArrowLeft, ArrowRight, Crop, ImagePlus, Star, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState, type DragEvent } from 'react';
import ImageCropDialog, { checkPick, type CropSpec } from '@/components/business/ImageCropDialog';
import { MAX_PRODUCT_PHOTOS } from '@/lib/market';

/** One photo in the form: already stored (has an id) or waiting to be uploaded when the item is saved (has a file). */
export interface PhotoItem {
  key: string;
  id?: string;
  file?: File;
  /** An address or a data: URL (the site's policy allows data: images, not blob: ones). */
  src: string;
  alt: string;
  cover: boolean;
  /** 0-100 while this photo is uploading. */
  progress?: number;
  error?: string;
  /** The stored photo this upload replaces (a cropped copy): it is removed when the item is saved. */
  replaces?: string;
}

const MAX_SIDE = 1600;
const CROP: CropSpec = { aspect: 4 / 3, maxWidth: MAX_SIDE, format: 'jpeg', allowFit: true, baseName: 'photo' };

const readAsDataUrl = (f: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('read'));
    r.readAsDataURL(f);
  });

/**
 * A picked photo is shrunk in the browser (longest side 1600 px, JPEG) so a 12 MB phone photo uploads in seconds and always fits the
 * server's 5 MB limit. The server still checks type, size and content and scans the file; this only makes the file small.
 */
export async function preparePhoto(file: File): Promise<{ file: File; src: string }> {
  const url = await readAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const el = new Image();
    el.onload = () => res(el);
    el.onerror = () => rej(new Error('decode'));
    el.src = url;
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86));
  if (!blob) throw new Error('encode');
  const out = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
  return { file: out, src: await readAsDataUrl(out) };
}

/** Moves one entry; the cover stays the cover wherever it goes. */
export const moveItem = <T,>(list: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
};

let counter = 0;
export const newKey = () => `p${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * The photo manager of the product form: add several photos at once (pick, drop or take a picture on a phone), choose the cover, crop,
 * reorder (drag, or the move buttons: no drag needed), describe each photo, remove. Nothing is uploaded until the item is saved.
 */
export default function ProductPhotos({ items, onChange, locked }: { items: PhotoItem[]; onChange: (next: PhotoItem[]) => void; locked: boolean }) {
  const t = useTranslations('mkt.photos');
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [live, setLive] = useState('');
  const [over, setOver] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [crop, setCrop] = useState<{ index: number; file: File } | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (files: File[]) => {
    if (locked || files.length === 0) return;
    setMessage(null);
    const room = MAX_PRODUCT_PHOTOS - items.length;
    if (room <= 0) {
      setMessage({ kind: 'error', text: t('maxPhotos', { max: MAX_PRODUCT_PHOTOS }) });
      return;
    }
    const take = files.slice(0, room);
    const skipped = files.length - take.length;
    setBusy(true);
    const added: PhotoItem[] = [];
    let bad = 0;
    for (const f of take) {
      const problem = checkPick(f);
      if (problem) {
        bad++;
        setMessage({ kind: 'error', text: problem === 'size' ? t('sizeError', { name: f.name }) : t('typeError', { name: f.name }) });
        continue;
      }
      try {
        const p = await preparePhoto(f);
        added.push({ key: newKey(), file: p.file, src: p.src, alt: '', cover: false });
      } catch {
        bad++;
        setMessage({ kind: 'error', text: t('readError', { name: f.name }) });
      }
    }
    setBusy(false);
    if (added.length === 0) return;
    const next = [...items, ...added];
    if (!next.some((i) => i.cover)) next[0] = { ...next[0]!, cover: true };
    onChange(next);
    if (skipped > 0) setMessage({ kind: 'error', text: t('someSkipped', { n: skipped, max: MAX_PRODUCT_PHOTOS }) });
    else if (bad === 0) setLive(t('added', { n: added.length }));
  };

  const setCover = (i: number) => {
    onChange(items.map((x, j) => ({ ...x, cover: j === i })));
    setLive(t('coverSet', { n: i + 1 }));
  };
  const remove = (i: number) => {
    const next = items.filter((_, j) => j !== i);
    if (next.length > 0 && !next.some((x) => x.cover)) next[0] = { ...next[0]!, cover: true };
    onChange(next);
    setLive(t('removed'));
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    onChange(moveItem(items, from, to));
    setLive(t('moved', { from: from + 1, to: to + 1, total: items.length }));
  };
  const setAlt = (i: number, alt: string) => onChange(items.map((x, j) => (j === i ? { ...x, alt } : x)));

  const startCrop = async (i: number) => {
    const it = items[i]!;
    if (it.file) return setCrop({ index: i, file: it.file });
    try {
      const res = await fetch(it.src, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('fetch');
      const blob = await res.blob();
      setCrop({ index: i, file: new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }) });
    } catch {
      setMessage({ kind: 'error', text: t('readError', { name: String(i + 1) }) });
    }
  };
  const cropped = async (file: File) => {
    if (!crop) return;
    const i = crop.index;
    const old = items[i]!;
    const src = await readAsDataUrl(file);
    // A cropped stored photo becomes a new upload; the stored one is removed when the item is saved (see `replaces`).
    onChange(items.map((x, j) => (j === i ? { key: newKey(), file, src, alt: old.alt, cover: old.cover, replaces: old.replaces ?? old.id } : x)));
    setCrop(null);
  };

  const onDropFiles = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files?.length) void add([...e.dataTransfer.files]);
  };

  return (
    <div className="mk-photos">
      <div
        className={`mk-drop${over ? ' over' : ''}`}
        onDragOver={(e) => {
          if (dragFrom === null && !locked) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => dragFrom === null && onDropFiles(e)}
      >
        <ImagePlus size={28} aria-hidden="true" />
        <div className="mk-drop-text">
          <strong>{t('dropTitle')}</strong>
          <span className="mut">{t('dropHint', { max: MAX_PRODUCT_PHOTOS })}</span>
        </div>
        <button type="button" className="btn btn-secondary" disabled={locked || busy || items.length >= MAX_PRODUCT_PHOTOS} onClick={() => input.current?.click()}>
          {busy ? t('preparing') : t('add')}
        </button>
        <input
          ref={input}
          id="pf-photos"
          type="file"
          className="sr"
          accept="image/png,image/jpeg,image/webp"
          multiple
          tabIndex={-1}
          aria-label={t('add')}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            void add(files);
          }}
        />
      </div>
      <p className="hint">{t('count', { n: items.length, max: MAX_PRODUCT_PHOTOS })}</p>
      {message ? (
        <p className={message.kind === 'error' ? 'message message-error' : 'message message-ok'} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      ) : null}
      <p className="sr" role="status" aria-live="polite">
        {live}
      </p>

      {items.length === 0 ? (
        <p className="mk-photos-empty mut">{t('empty')}</p>
      ) : (
        <ul className="mk-tiles" aria-label={t('listLabel')}>
          {items.map((it, i) => (
            <li
              key={it.key}
              className={`mk-tile${it.cover ? ' is-cover' : ''}${dragFrom === i ? ' dragging' : ''}${dropAt === i && dragFrom !== null && dragFrom !== i ? ' drop-here' : ''}`}
              draggable={!locked}
              onDragStart={(e) => {
                setDragFrom(i);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(i));
              }}
              onDragOver={(e) => {
                if (dragFrom !== null) {
                  e.preventDefault();
                  setDropAt(i);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null) move(dragFrom, i);
                setDragFrom(null);
                setDropAt(null);
              }}
              onDragEnd={() => {
                setDragFrom(null);
                setDropAt(null);
              }}
            >
              <div className="mk-tile-img">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (data: URL) or a private-bucket route */}
                <img src={it.src} alt={it.alt || t('photoN', { n: i + 1 })} width={320} height={240} draggable={false} />
                {it.cover ? (
                  <span className="mk-cover-badge">
                    <Star size={12} aria-hidden="true" /> {t('cover')}
                  </span>
                ) : null}
                {it.file && it.progress === undefined ? <span className="mk-new-badge">{t('notUploaded')}</span> : null}
                {it.progress !== undefined ? (
                  <span className="mk-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progress)} aria-label={t('uploadingPhoto', { n: i + 1 })}>
                    <span style={{ width: `${it.progress}%` }} />
                  </span>
                ) : null}
              </div>
              {it.error ? <p className="mk-tile-error" role="alert">{it.error}</p> : null}
              <div className="mk-tile-tools" role="group" aria-label={t('photoN', { n: i + 1 })}>
                <button type="button" className="mk-ic" onClick={() => move(i, i - 1)} disabled={locked || i === 0} aria-label={t('moveEarlier', { n: i + 1 })} title={t('moveEarlier', { n: i + 1 })}>
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
                <button type="button" className="mk-ic" onClick={() => move(i, i + 1)} disabled={locked || i === items.length - 1} aria-label={t('moveLater', { n: i + 1 })} title={t('moveLater', { n: i + 1 })}>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button type="button" className="mk-ic" onClick={() => setCover(i)} disabled={locked || it.cover} aria-pressed={it.cover} aria-label={t('makeCover', { n: i + 1 })} title={t('makeCover', { n: i + 1 })}>
                  <Star size={16} aria-hidden="true" />
                </button>
                <button type="button" className="mk-ic" onClick={() => void startCrop(i)} disabled={locked} aria-label={t('crop', { n: i + 1 })} title={t('crop', { n: i + 1 })}>
                  <Crop size={16} aria-hidden="true" />
                </button>
                <button type="button" className="mk-ic mk-ic-danger" onClick={() => remove(i)} disabled={locked} aria-label={t('remove', { n: i + 1 })} title={t('remove', { n: i + 1 })}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
              <label className="mk-alt">
                <span className="sr">{t('altLabel', { n: i + 1 })}</span>
                <input type="text" value={it.alt} maxLength={160} placeholder={t('altPlaceholder')} disabled={locked} onChange={(e) => setAlt(i, e.target.value)} />
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">{t('reviewNote')}</p>
      {crop ? <ImageCropDialog file={crop.file} spec={CROP} title={t('cropTitle', { n: crop.index + 1 })} onCancel={() => setCrop(null)} onDone={(f) => void cropped(f)} /> : null}
    </div>
  );
}
