import { Link } from '@/i18n/navigation';

export interface Crumb {
  label: string;
  /** Omit on the current page. */
  href?: string;
}

/** Breadcrumb trail. The last item is the current page (aria-current); earlier ones are links. `label` names the landmark. */
export default function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  return (
    <nav aria-label={label} className="bc">
      <ol>
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`}>
              {c.href && !last ? <Link href={c.href}>{c.label}</Link> : <span aria-current={last ? 'page' : undefined}>{c.label}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
