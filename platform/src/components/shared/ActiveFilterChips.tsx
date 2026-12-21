import { X } from 'lucide-react';
import { Link } from '@/i18n/navigation';

export interface Chip {
  key: string;
  label: string;
  /** The address without this filter. */
  href: string;
}

/** The filters in force, each removable, with one way to clear them all. `removeLabel(chip)` names each link for screen readers. */
export default function ActiveFilterChips({ chips, label, removeLabel, clear }: { chips: Chip[]; label: string; removeLabel: (chip: string) => string; clear: { href: string; label: string } }) {
  if (chips.length === 0) return null;
  return (
    <div className="afc">
      <ul aria-label={label}>
        {chips.map((c) => (
          <li key={c.key}>
            <Link href={c.href} className="afc-chip" aria-label={removeLabel(c.label)}>
              {c.label}
              <X size={14} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href={clear.href} className="afc-clear">
        {clear.label}
      </Link>
    </div>
  );
}
