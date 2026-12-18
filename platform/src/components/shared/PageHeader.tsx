import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { helpUi } from '@/content/help/ui';
import { guideBySlug } from '@/content/help';
import Breadcrumbs, { type Crumb } from './Breadcrumbs';

/**
 * One page header for every workspace page: breadcrumbs (optional), title, one sentence, and the primary actions on the right
 * (stacked on phones). `breadcrumbs` takes the trail and its landmark label; `eyebrow` stays for older callers.
 */
export default function PageHeader({
  title,
  sub,
  actions,
  eyebrow,
  help,
  locale,
  breadcrumbs,
}: {
  title: string;
  sub?: string;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  help?: string;
  locale?: string;
  breadcrumbs?: { items: Crumb[]; label: string };
}) {
  const lead = breadcrumbs ? <Breadcrumbs items={breadcrumbs.items} label={breadcrumbs.label} /> : eyebrow;
  return (
    <header className="pagehead pagehead-x">
      <div className="pagehead-text">
        {lead ? <div className="pagehead-eyebrow">{lead}</div> : null}
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
        {help && locale && guideBySlug(help) ? <p><Link className="help-link" href={`/help/${guideBySlug(help)!.category}/${help}`}>{helpUi(locale).howTo}</Link></p> : null}
      </div>
      {actions ? <div className="pagehead-actions">{actions}</div> : null}
    </header>
  );
}
