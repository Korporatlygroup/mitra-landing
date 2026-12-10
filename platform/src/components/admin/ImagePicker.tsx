'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

/**
 * Chooses a picture and prepares it in the browser: re-drawn to WebP at a web size (which also drops camera metadata), with
 * zoom and position controls for the 16:9 cover and a small copy for cards. The server checks the bytes again.
 */
const WIDE = 1600;
const SMALL = 640;
const LIMIT = 700 * 1024;

async function render(img: ImageBitmap, width: number, crop: { zoom: number; x: number; y: number } | null): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (crop) {
    const ratio = 16 / 9;
    const base = sw / sh > ratio ? { w: sh * ratio, h: sh } : { w: sw, h: sw / ratio };
    sw = base.w / crop.zoom;
    sh = base.h / crop.zoom;
    sx = (img.width - sw) * (crop.x / 100);
    sy = (img.height - sh) * (crop.y / 100);
  }
  canvas.width = Math.min(width, Math.round(sw));
  canvas.height = Math.round((canvas.width * sh) / sw);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  // Some browsers cannot write WebP and hand back a PNG instead; those get a JPEG.
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const quality of [0.86, 0.72, 0.58, 0.45]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
      if (!blob || blob.type !== type) break;
      if (blob.size <= LIMIT) return blob;
    }
  }
  return null;
}

function put(input: HTMLInputElement | null, blob: Blob, name: string) {
  if (!input) return;
  const dt = new DataTransfer();
  dt.items.add(new File([blob], name, { type: blob.type }));
  input.files = dt.files;
}

export default function ImagePicker({ id, name, label, hint, crop = false, required = false }: { id: string; name: string; label: string; hint?: string; crop?: boolean; required?: boolean }) {
  const t = useTranslations('news2.hubAdmin');
  const main = useRef<HTMLInputElement>(null);
  const small = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [pos, setPos] = useState({ zoom: 1, x: 50, y: 50 });
  const [preview, setPreview] = useState('');

  const choose = (file: File | undefined) => {
    setPreview('');
    setImage(null);
    if (small.current) small.current.value = '';
    if (!file) return;
    // createImageBitmap needs no blob: address, which the content policy does not allow.
    void createImageBitmap(file)
      .then((bitmap) => {
        setPos({ zoom: 1, x: 50, y: 50 });
        setImage(bitmap);
      })
      .catch(() => {
        /* not a picture the browser can read: the server will refuse it with a message */
      });
  };

  // A form reset empties the file input, so the preview must not suggest the picture is still attached.
  useEffect(() => {
    const form = main.current?.form;
    const clear = () => {
      setImage(null);
      setPreview('');
    };
    form?.addEventListener('reset', clear);
    return () => form?.removeEventListener('reset', clear);
  }, []);

  useEffect(() => {
    if (!image) return;
    let stale = false;
    void (async () => {
      const wide = await render(image, WIDE, crop ? pos : null);
      if (stale || !wide) return;
      put(main.current, wide, 'picture.webp');
      const reader = new FileReader();
      reader.onload = () => {
        if (!stale) setPreview(String(reader.result));
      };
      reader.readAsDataURL(wide);
      if (crop) {
        const mini = await render(image, SMALL, pos);
        if (!stale && mini) put(small.current, mini, 'small.webp');
      }
    })();
    return () => {
      stale = true;
    };
  }, [image, pos, crop]);

  const range = (key: 'zoom' | 'x' | 'y', text: string, min: number, max: number, step: number) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: '9rem' }}>{text}</span>
      <input type="range" min={min} max={max} step={step} value={pos[key]} onChange={(e) => setPos({ ...pos, [key]: Number(e.target.value) })} style={{ flex: 1 }} />
    </label>
  );

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input ref={main} id={id} name={name} type="file" accept="image/png,image/jpeg,image/webp" required={required} onChange={(e) => choose(e.target.files?.[0])} aria-describedby={hint ? `${id}-hint` : undefined} />
      {crop ? <input ref={small} type="file" name={`${name}_small`} hidden aria-hidden="true" tabIndex={-1} /> : null}
      {hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {preview ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid={`${id}-preview`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t('preview')} style={{ maxWidth: '24rem', width: '100%', height: 'auto', borderRadius: 12 }} />
          {crop ? (
            <fieldset style={{ maxWidth: '24rem' }}>
              <legend>{t('crop')}</legend>
              {range('zoom', t('zoom'), 1, 3, 0.1)}
              {range('x', t('moveX'), 0, 100, 1)}
              {range('y', t('moveY'), 0, 100, 1)}
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
