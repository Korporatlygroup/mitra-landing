'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Dialog } from '@/components/ui/Overlay';

export const PICK_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** The picked file may be a large phone photo: it is cropped and re-encoded in the browser, and the result must fit the 5 MB server limit. */
export const PICK_MAX_BYTES = 25 * 1024 * 1024;

/** 'type' or 'size' when the picked file is not acceptable, otherwise null. */
export function checkPick(f: File): 'type' | 'size' | null {
  if (!PICK_TYPES.includes(f.type)) return 'type';
  if (f.size > PICK_MAX_BYTES) return 'size';
  return null;
}

export interface CropSpec {
  /** Frame width divided by frame height. */
  aspect: number;
  /** Widest output, in pixels. The picture is never scaled up beyond its own resolution. */
  maxWidth: number;
  format: 'png' | 'jpeg';
  /** Allows zooming out until the whole picture fits inside the frame (logos should not be cut off). */
  allowFit?: boolean;
  /** A round frame (profile picture): the saved file is still square. */
  round?: boolean;
  baseName: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Crop dialog: drag the picture or use the sliders (zoom, left/right, up/down), then "Use this image". The cropped file is produced in
 * the browser with a canvas and is what gets uploaded; the server still checks type, size, metadata and malware on that file.
 */
export default function ImageCropDialog({ file, spec, title, onCancel, onDone }: { file: File; spec: CropSpec; title: string; onCancel: () => void; onDone: (cropped: File) => void }) {
  const t = useTranslations('dirx');
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    // A data: URL, not a blob: URL: the site's Content-Security-Policy allows data: images but not blob: ones.
    let alive = true;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      const el = new Image();
      el.onload = () => {
        if (!alive) return;
        setImg(el);
        setSrc(url);
      };
      el.onerror = () => alive && setFailed(true);
      el.src = url;
    };
    reader.onerror = () => alive && setFailed(true);
    reader.readAsDataURL(file);
    return () => {
      alive = false;
    };
  }, [file]);

  // The frame is sized by CSS (aspect-ratio); its real pixel size is measured so the maths matches what is on screen.
  const measure = useCallback(() => {
    const r = frame.current?.getBoundingClientRect();
    if (r && r.width > 0) setBox((b) => (Math.abs(b.w - r.width) > 0.5 || Math.abs(b.h - r.height) > 0.5 ? { w: r.width, h: r.height } : b));
  }, []);
  useEffect(() => {
    measure();
    const node = frame.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [measure, img]);

  const iw = img?.naturalWidth ?? 1;
  const ih = img?.naturalHeight ?? 1;
  const cover = box.w > 0 ? Math.max(box.w / iw, box.h / ih) : 1;
  const minZoom = useMemo(() => (spec.allowFit && box.w > 0 ? Math.min(1, Math.min(box.w / iw, box.h / ih) / cover) : 1), [spec.allowFit, box, iw, ih, cover]);
  const z = clamp(zoom, minZoom, 4);
  const scale = cover * z;
  const maxX = Math.max(0, (iw * scale - box.w) / 2);
  const maxY = Math.max(0, (ih * scale - box.h) / 2);
  const px = clamp(pan.x, -maxX, maxX);
  const py = clamp(pan.y, -maxY, maxY);

  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px, py };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setPan({ x: clamp(d.px + e.clientX - d.x, -maxX, maxX), y: clamp(d.py + e.clientY - d.y, -maxY, maxY) });
  };
  const onUp = () => {
    drag.current = null;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 30 : 10;
    const go = (dx: number, dy: number) => {
      e.preventDefault();
      setPan({ x: clamp(px + dx, -maxX, maxX), y: clamp(py + dy, -maxY, maxY) });
    };
    if (e.key === 'ArrowLeft') go(-step, 0);
    else if (e.key === 'ArrowRight') go(step, 0);
    else if (e.key === 'ArrowUp') go(0, -step);
    else if (e.key === 'ArrowDown') go(0, step);
    else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setZoom(clamp(z + 0.1, minZoom, 4));
    } else if (e.key === '-') {
      e.preventDefault();
      setZoom(clamp(z - 0.1, minZoom, 4));
    }
  };

  const confirm = async () => {
    if (!img || box.w === 0) return;
    setBusy(true);
    try {
      const outW = Math.max(64, Math.min(spec.maxWidth, Math.round(box.w / scale)));
      const outH = Math.round(outW / spec.aspect);
      const k = outW / box.w;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      if (spec.format === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (box.w / 2 + px - (iw * scale) / 2) * k, (box.h / 2 + py - (ih * scale) / 2) * k, iw * scale * k, ih * scale * k);
      const mime = spec.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.9));
      if (!blob) throw new Error('encode failed');
      onDone(new File([blob], `${spec.baseName}.${spec.format === 'png' ? 'png' : 'jpg'}`, { type: mime }));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const xVal = maxX > 0 ? Math.round((px / maxX) * 100) : 0;
  const yVal = maxY > 0 ? Math.round((py / maxY) * 100) : 0;
  return (
    <Dialog open onClose={onCancel} title={title} closeLabel={t('cropCancel')}>
      <div className="crop">
        <p className="mut crop-help">{t('cropHelp')}</p>
        {failed ? (
          <p className="message message-error" role="alert">
            {t('cropFailed')}
          </p>
        ) : (
          <div
            ref={frame}
            className={`crop-frame${spec.round ? ' crop-round' : ''}`}
            style={{ aspectRatio: String(spec.aspect), maxWidth: spec.aspect >= 1 ? '100%' : `${Math.round(spec.aspect * 340)}px` }}
            role="group"
            aria-label={t('cropPreview')}
            tabIndex={0}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
          >
            {src && box.w > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL, cropped in the browser before upload
              <img
                src={src}
                alt=""
                draggable={false}
                style={{ width: iw * scale, height: ih * scale, transform: `translate(${box.w / 2 + px - (iw * scale) / 2}px, ${box.h / 2 + py - (ih * scale) / 2}px)` }}
              />
            ) : null}
          </div>
        )}
        {failed ? null : (
          <div className="crop-controls">
            <label className="crop-row">
              <span>{t('cropZoom')}</span>
              <input type="range" min={minZoom} max={4} step={0.01} value={z} onChange={(e) => setZoom(Number(e.target.value))} aria-label={t('cropZoom')} />
            </label>
            <label className="crop-row">
              <span>{t('cropX')}</span>
              <input type="range" min={-100} max={100} step={1} value={xVal} disabled={maxX === 0} onChange={(e) => setPan({ x: (Number(e.target.value) / 100) * maxX, y: py })} aria-label={t('cropX')} />
            </label>
            <label className="crop-row">
              <span>{t('cropY')}</span>
              <input type="range" min={-100} max={100} step={1} value={yVal} disabled={maxY === 0} onChange={(e) => setPan({ x: px, y: (Number(e.target.value) / 100) * maxY })} aria-label={t('cropY')} />
            </label>
          </div>
        )}
        <div className="crop-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={reset} disabled={failed}>
            {t('cropReset')}
          </button>
          <span className="crop-spacer" />
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t('cropCancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={confirm} disabled={!img || failed || busy} aria-busy={busy} data-autofocus>
            {t('cropUse')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
