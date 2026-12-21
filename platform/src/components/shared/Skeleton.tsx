/** Loading placeholders. Decorative (aria-hidden); pair with a visible or screen-reader "Loading" label on the container (aria-busy). */
export function Skeleton({ width, height = 14, className }: { width?: string | number; height?: string | number; className?: string }) {
  return <span className={`skel${className ? ` ${className}` : ''}`} style={{ width, height }} aria-hidden="true" />;
}

export function SkeletonCards({ count = 6, label }: { count?: number; label: string }) {
  return (
    <div className="skel-grid" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skel-card" aria-hidden="true">
          <Skeleton width="38%" height={12} />
          <Skeleton width="86%" height={18} />
          <Skeleton width="60%" />
          <Skeleton width="100%" />
          <Skeleton width="72%" />
        </div>
      ))}
    </div>
  );
}
