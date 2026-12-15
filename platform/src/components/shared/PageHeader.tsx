import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { helpUi } from '@/content/help/ui';
import { guideBySlug } from '@/content/help';

/** One page header for every workspace page: title, one sentence, and the primary actions on the right (stacked on phones). */
export default function PageHeader({ title, sub, actions, eyebrow, help, locale }: { title: string; sub?: string; actions?: ReactNode; eyebrow?: ReactNode; help?: string; locale?: string }) {
  return (
    <header className="pagehead pagehead-x">
      <div className="pagehead-text">
        {eyebrow ? <div className="pagehead-eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
        {help && locale && guideBySlug(help) ? <p><Link className="help-link" href={`/help/${guideBySlug(help)!.category}/${help}`}>{helpUi(locale).howTo}</Link></p> : null}
      </div>
      {actions ? <div className="pagehead-actions">{actions}</div> : null}
    </header>
  );
}
