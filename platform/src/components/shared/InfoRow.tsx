import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** One labelled fact with its own icon. Use inside <InfoList> (a description list), so the label and value stay associated for assistive technology. */
export function InfoRow({ icon: Icon, label, children, tone }: { icon: LucideIcon; label: string; children: ReactNode; tone?: 'muted' }) {
  return (
    <div className={`inforow${tone ? ` inforow-${tone}` : ''}`}>
      <dt>
        <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
        <span>{label}</span>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

/** A list of InfoRow. `compact` puts label and value on one line (cards); the default stacks them (panels). */
export function InfoList({ children, compact, className }: { children: ReactNode; compact?: boolean; className?: string }) {
  return <dl className={`infolist${compact ? ' infolist-compact' : ''}${className ? ` ${className}` : ''}`}>{children}</dl>;
}
