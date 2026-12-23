import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/shared/Skeleton';

/** Shown while a search or a listing loads: the same grid of cards, so nothing jumps when the results arrive. */
export default function Loading() {
  const t = useTranslations('mkt');
  return (
    <div className="wide mk-page" role="status" aria-busy="true" aria-label={t('loading')}>
      <Skeleton width="40%" height={32} />
      <div style={{ height: 16 }} />
      <Skeleton width="100%" height={120} />
      <ul className="mk-grid" aria-hidden="true" style={{ marginTop: 20 }}>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <div className="mk-card mk-card-skel">
              <span className="skel mk-skel-img" />
              <span className="mk-card-body">
                <Skeleton width="50%" height={12} />
                <Skeleton width="90%" height={18} />
                <Skeleton width="40%" height={16} />
                <Skeleton width="70%" height={14} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
