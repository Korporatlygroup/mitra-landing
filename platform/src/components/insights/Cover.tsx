import Icon from '@/components/ui/Icon';
import { CAT_STYLE } from '@/components/workspace/NewsCategoryTile';
import { coverSrcSet, coverUrl } from '@/lib/insights';
import type { NewsCategory } from '@/server/services/news';

const TONE: Record<NewsCategory, 'gold' | 'brand' | 'ink' | 'blue'> = {
  grants: 'gold', financing: 'gold', equipment: 'ink', training: 'blue', trade_fairs: 'brand', ai_digital: 'blue', news: 'ink',
  policy: 'ink', export: 'blue', sourcing: 'blue', guides: 'brand', stories: 'brand', deadlines: 'gold', community: 'brand',
};

/** The article's picture, or a branded tile for its category. `eager` is for the one picture above the fold. */
export default function Cover({ path, category, alt = '', eager = false, sizes = '(max-width: 639px) 100vw, 24rem' }: { path?: string | null; category: NewsCategory; alt?: string; eager?: boolean; sizes?: string }) {
  const src = coverUrl(path);
  const srcSet = coverSrcSet(path);
  return (
    <span className="icover">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} srcSet={srcSet} sizes={srcSet ? sizes : undefined} alt={alt} width={1600} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <span className={`icover-art icover-${TONE[category]}`} aria-hidden="true">
          <Icon name={CAT_STYLE[category].icon} size={44} stroke={1.6} />
        </span>
      )}
    </span>
  );
}
