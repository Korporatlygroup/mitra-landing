'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Icon from '@/components/ui/Icon';
import { attachmentUrl } from '@/lib/attachments';

interface Photo { id: string; name: string; size: string }
export interface ViewerLabels { title: string; close: string; prev: string; next: string; zoomIn: string; zoomOut: string; fit: string; download: string; counter: string; failed: string }

const MIN = 1;
const MAX = 4;
const STEP = 0.5;

/**
 * Photo viewer for the photos of one conversation. Any link marked data-att-open inside the conversation opens it (event delegation, so the
 * message list stays a server-rendered page). Previous/next across the whole conversation, zoom, keyboard (arrows, + - 0, Esc), swipe on touch,
 * and a download link. It opens a native dialog, so the browser traps focus, closes on Esc and returns focus to the photo that opened it.
 */
export default function AttachmentViewer({ labels }: { labels: ViewerLabels }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [base, setBase] = useState<{ w: number; h: number } | null>(null);

  const photo = photos[index];

  const show = useCallback((n: number) => { setIndex(n); setZoom(1); setState('loading'); setBase(null); stage.current?.scrollTo(0, 0); }, []);

  useEffect(() => {
    const open = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-att-open]');
      if (!a) return;
      const pane = a.closest('.conv') ?? document;
      const all = Array.from(pane.querySelectorAll<HTMLAnchorElement>('a[data-att-open]')).map((x) => ({ id: x.dataset.attId ?? '', name: x.dataset.attName ?? '', size: x.dataset.attSize ?? '' })).filter((p) => p.id);
      const at = all.findIndex((p) => p.id === a.dataset.attId);
      if (at < 0) return;
      e.preventDefault();
      setPhotos(all);
      show(at);
      if (!dlg.current?.open) dlg.current?.showModal();
    };
    document.addEventListener('click', open);
    return () => document.removeEventListener('click', open);
  }, [show]);

  const go = useCallback((d: number) => { if (photos.length > 1) show((index + d + photos.length) % photos.length); }, [index, photos.length, show]);
  const zoomBy = useCallback((d: number) => setZoom((z) => Math.min(MAX, Math.max(MIN, Math.round((z + d) * 10) / 10))), []);

  const onKey = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(STEP); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(-STEP); }
    else if (e.key === '0') { e.preventDefault(); setZoom(1); }
  };

  // While zoomed in, the picture is wider than the stage and scrolls inside it; at 1 it fits the screen.
  const measure = () => {
    const el = img.current;
    if (!el) return;
    setState('ready');
    if (!base && zoom === 1) setBase({ w: el.clientWidth, h: el.clientHeight });
  };
  const sizeStyle = zoom > 1 && base ? { width: base.w * zoom, height: base.h * zoom, maxWidth: 'none', maxHeight: 'none' } : undefined;

  const down = (e: ReactPointerEvent) => { if (e.pointerType === 'touch' && zoom === 1) swipe.current = { x: e.clientX, y: e.clientY }; };
  const up = (e: ReactPointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
  };

  const close = () => dlg.current?.close();
  const counter = labels.counter.replace('{n}', String(index + 1)).replace('{total}', String(photos.length));

  return (
    <dialog ref={dlg} className="vw" aria-label={labels.title} onKeyDown={onKey} onClose={() => { setPhotos([]); setZoom(1); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      {photo ? (
        <div className="vw-box">
          <header className="vw-bar">
            <div className="vw-title"><strong title={photo.name}>{photo.name}</strong><span>{photos.length > 1 ? `${counter} · ` : ''}{photo.size}</span></div>
            <div className="vw-tools">
              <button type="button" onClick={() => zoomBy(-STEP)} disabled={zoom <= MIN} aria-label={labels.zoomOut}><Icon name="zoomout" size={20} /></button>
              <button type="button" className="vw-zoom" onClick={() => setZoom(1)} aria-label={labels.fit} disabled={zoom === 1}>{Math.round(zoom * 100)}%</button>
              <button type="button" onClick={() => zoomBy(STEP)} disabled={zoom >= MAX} aria-label={labels.zoomIn}><Icon name="zoomin" size={20} /></button>
              <a className="vw-btn" href={attachmentUrl(photo.id, true)} aria-label={labels.download} title={labels.download}><Icon name="download" size={20} /></a>
              <button type="button" onClick={close} aria-label={labels.close}><Icon name="x" size={22} /></button>
            </div>
          </header>
          <div ref={stage} className={`vw-stage${zoom > 1 ? ' is-zoomed' : ''}`} onPointerDown={down} onPointerUp={up}>
            {state === 'failed' ? <p className="vw-fail" role="alert">{labels.failed}</p> : null}
            {/* eslint-disable-next-line @next/next/no-img-element -- authorised route, short-lived redirect */}
            <img key={photo.id} ref={img} src={attachmentUrl(photo.id)} alt={photo.name} className={state === 'ready' ? 'is-ready' : ''} style={sizeStyle}
              onLoad={measure} onError={() => setState('failed')} onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))} draggable={false} />
            {state === 'loading' ? <span className="vw-spin" aria-hidden="true" /> : null}
          </div>
          {photos.length > 1 ? (
            <>
              <button type="button" className="vw-nav is-prev" onClick={() => go(-1)} aria-label={labels.prev}><Icon name="left" size={26} /></button>
              <button type="button" className="vw-nav is-next" onClick={() => go(1)} aria-label={labels.next}><Icon name="right" size={26} /></button>
            </>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
