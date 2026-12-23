'use client';

import { Images } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Dialog } from '@/components/ui/Overlay';
import type { MarketMedia } from '@/lib/market';
import ProductGallery from './ProductGallery';

/** A piece of recent work with photos: the cover photo opens a viewer with all of them (zoom included). Text-only work is not shown here. */
export default function ProjectCard({ title, meta, description, media }: { title: string; meta: string; description: string | null; media: MarketMedia[] }) {
  const t = useTranslations('mkt.project');
  const [open, setOpen] = useState(false);
  const cover = media.find((m) => m.cover) ?? media[0];
  return (
    <>
      {cover ? (
        <button type="button" className="mk-proj-img" onClick={() => setOpen(true)} aria-label={t('open', { name: title, n: media.length })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
          <img src={`/api/v1/market-media/${cover.id}`} alt={cover.alt ?? ''} width={480} height={360} loading="lazy" decoding="async" />
          {media.length > 1 ? (
            <span className="mk-card-count">
              <Images size={12} aria-hidden="true" /> {media.length}
            </span>
          ) : null}
        </button>
      ) : null}
      <h3>{title}</h3>
      {meta ? <p className="mut svc-meta">{meta}</p> : null}
      {description ? <p className="svc-desc">{description}</p> : null}
      <Dialog open={open} onClose={() => setOpen(false)} title={title} closeLabel={t('close')}>
        {open ? <ProductGallery media={media} name={title} /> : null}
      </Dialog>
    </>
  );
}
