'use client';

import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Dialog } from '@/components/ui/Overlay';
import type { MarketMedia } from '@/lib/market';

/**
 * The photos of one listing: a large view with thumbnails below (side by side on wide screens), arrows, and a full-screen viewer with
 * zoom (click or tap the photo, or the + and - buttons; drag or scroll to look around while zoomed; arrow keys change photo).
 * Every photo has a description for screen readers (the business's own, or "<name>, photo n of m").
 */
export default function ProductGallery({ media, name }: { media: MarketMedia[]; name: string }) {
  const t = useTranslations('mkt.gallery');
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const n = media.length;
  const go = (d: number) => {
    setAt((i) => (i + d + n) % n);
    setZoom(false);
  };
  const alt = (i: number) => media[i]?.alt || t('alt', { name, n: i + 1, total: n });
  const url = (i: number) => `/api/v1/market-media/${media[i]!.id}`;

  // Wide photos load one ahead so arrows feel instant.
  useEffect(() => {
    if (n < 2) return;
    const img = new Image();
    img.src = url((at + 1) % n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, n]);

  if (n === 0) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === '+' || e.key === '=') setZoom(true);
    else if (e.key === '-') setZoom(false);
  };

  return (
    <div className="mk-gal" onKeyDown={onKey}>
      <div className="mk-gal-main">
        <button type="button" className="mk-gal-open" onClick={() => setOpen(true)} aria-label={t('open', { n: at + 1, total: n })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
          <img key={media[at]!.id} src={url(at)} alt={alt(at)} width={960} height={720} fetchPriority="high" />
          <span className="mk-gal-zoomhint" aria-hidden="true">
            <Maximize2 size={16} /> {t('zoomHint')}
          </span>
        </button>
        {n > 1 ? (
          <>
            <button type="button" className="mk-gal-arrow prev" onClick={() => go(-1)} aria-label={t('prev')}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button type="button" className="mk-gal-arrow next" onClick={() => go(1)} aria-label={t('next')}>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
            <span className="mk-gal-count" aria-live="polite">
              {at + 1} / {n}
            </span>
          </>
        ) : null}
      </div>
      {n > 1 ? (
        <ul className="mk-gal-thumbs" aria-label={t('thumbs')}>
          {media.map((m, i) => (
            <li key={m.id}>
              <button type="button" className="mk-gal-thumb" aria-current={i === at ? 'true' : undefined} onClick={() => { setAt(i); setZoom(false); }} aria-label={t('show', { n: i + 1, total: n })}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
                <img src={`/api/v1/market-media/${m.id}`} alt="" width={120} height={90} loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog open={open} onClose={() => { setOpen(false); setZoom(false); }} title={name} closeLabel={t('close')}>
        <div className="mk-lb" onKeyDown={onKey}>
          <div className={`mk-lb-stage${zoom ? ' zoomed' : ''}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
            <img src={url(at)} alt={alt(at)} onClick={() => setZoom((z) => !z)} draggable={false} />
          </div>
          <div className="mk-lb-bar">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(-1)} disabled={n < 2} aria-label={t('prev')}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span className="mut" aria-live="polite">
              {at + 1} / {n}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(1)} disabled={n < 2} aria-label={t('next')}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <span className="mk-lb-gap" />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setZoom(false)} disabled={!zoom} aria-label={t('zoomOut')}>
              <ZoomOut size={18} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setZoom(true)} disabled={zoom} aria-label={t('zoomIn')}>
              <ZoomIn size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="hint mk-lb-hint">{t('hint')}</p>
        </div>
      </Dialog>
    </div>
  );
}
