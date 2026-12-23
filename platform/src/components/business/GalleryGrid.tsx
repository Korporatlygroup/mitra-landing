'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Dialog } from '@/components/ui/Overlay';

/** Photo gallery of a public business page: a grid of thumbnails, each opening a larger view with previous and next. Approved photos only. */
export default function GalleryGrid({ ids, name, pendingIds = [] }: { ids: string[]; name: string; pendingIds?: string[] }) {
  const t = useTranslations('dirx');
  const [at, setAt] = useState<number | null>(null);
  const go = (d: number) => setAt((i) => (i === null ? i : (i + d + ids.length) % ids.length));
  return (
    <>
      <ul className="gal-grid">
        {ids.map((id, i) => (
          <li key={id}>
            <button type="button" className="gal-thumb" onClick={() => setAt(i)} aria-label={t('galleryView', { n: i + 1, total: ids.length })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
              <img src={`/api/v1/listing-media/${id}`} alt={t('galleryAlt', { name, n: i + 1 })} width={400} height={300} loading="lazy" />
              {pendingIds.includes(id) ? <span className="tag t-gold pf-pend">{t('statusWaiting')}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={at !== null} onClose={() => setAt(null)} title={name} closeLabel={t('galleryClose')}>
        {at !== null ? (
          <div className="gal-view">
            {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
            <img src={`/api/v1/listing-media/${ids[at]}`} alt={t('galleryAlt', { name, n: at + 1 })} />
            <div className="gal-nav">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(-1)} disabled={ids.length < 2} aria-label={t('galleryPrev')}>
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <span className="mut" aria-live="polite">
                {at + 1} / {ids.length}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(1)} disabled={ids.length < 2} aria-label={t('galleryNext')}>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
