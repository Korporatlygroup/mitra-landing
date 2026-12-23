import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';

/** A record page: the reading column and a summary panel that stays in view. On phones the panel comes first, in one column. */
export default function DetailLayout({ panel, panelLabel, children }: { panel: ReactNode; panelLabel: string; children: ReactNode }) {
  return (
    <div className="dtl">
      <aside className="dtl-panel" aria-label={panelLabel}>
        {panel}
      </aside>
      <div className="dtl-main">{children}</div>
    </div>
  );
}

/** A titled section of the reading column, with an optional note saying who the words come from. */
export function DetailSection({ id, title, source, children }: { id: string; title: string; source?: { label: string; tone: 'agency' | 'inok' | 'research' }; children: ReactNode }) {
  return (
    <section className="dtl-sec" aria-labelledby={id}>
      <div className="dtl-sechead">
        <h2 id={id}>{title}</h2>
        {source ? <span className={`dtl-src dtl-src-${source.tone}`}>{source.label}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** An external official link, marked as leaving INOK. */
export function OfficialLink({ href, children, variant, cta }: { href: string; children: ReactNode; variant?: 'primary' | 'secondary'; cta?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${variant ? `btn btn-${variant} dtl-ext` : 'dtl-ext'}${cta ? ' gdt-cta' : ''}`}>
      {children}
      <ExternalLink size={16} aria-hidden="true" />
    </a>
  );
}
