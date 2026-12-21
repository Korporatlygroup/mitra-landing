import type { ReactNode } from 'react';

export type IndicatorTone = 'success' | 'warning' | 'info' | 'neutral' | 'danger';

/**
 * A status as a dot and words. The words carry the meaning (never colour alone); the dot only reinforces it.
 * `hiddenPrefix` is read by screen readers only (for example "Status: ").
 */
export default function StatusIndicator({ label, tone = 'neutral', hiddenPrefix, icon }: { label: string; tone?: IndicatorTone; hiddenPrefix?: string; icon?: ReactNode }) {
  return (
    <span className={`stat stat-${tone}`}>
      {icon ?? <i className="stat-dot" aria-hidden="true" />}
      {hiddenPrefix ? <span className="sr">{hiddenPrefix}</span> : null}
      {label}
    </span>
  );
}
