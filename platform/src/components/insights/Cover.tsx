import '@/app/insights.css';
import { coverSrcSet, coverUrl, illustrationUrl } from '@/lib/insights';
import type { NewsCategory } from '@/server/services/news';

/**
 * The article's picture, or the original INOK editorial illustration for its category (public/news-art, see
 * public/news-art/credits.json). The illustration is decoration, so it has an empty alt text; the headline beside it
 * carries the meaning. Every cover is 16:9 and has explicit dimensions, so cards do not shift while loading.
 * `eager` is for the one picture above the fold.
 */
export default function Cover({ path, category, alt = '', eager = false, sizes = '(max-width: 639px) 100vw, 24rem' }: { path?: string | null; category: NewsCategory; alt?: string; eager?: boolean; sizes?: string }) {
  const src = coverUrl(path);
  const srcSet = coverSrcSet(path);
  return (
    <span className={'icover'}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src ?? illustrationUrl(category)} srcSet={srcSet} sizes={srcSet ? sizes : undefined} alt={src ? alt : ''} width={1600} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </span>
  );
}
