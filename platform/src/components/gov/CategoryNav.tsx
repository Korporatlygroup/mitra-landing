import { BookOpen, CalendarDays, FileText, Globe, GraduationCap, Landmark, LayoutGrid, Megaphone, Wallet, type LucideIcon } from 'lucide-react';
import ScrollStrip from '@/components/shared/ScrollStrip';
import { Link } from '@/i18n/navigation';
import type { CategoryKey } from '@/lib/gov-opportunities';

const ICONS: Record<CategoryKey, LucideIcon> = {
  all: LayoutGrid, grant: Landmark, financing: Wallet, training: GraduationCap, event: CalendarDays, international: Globe, tender: FileText, resource: BookOpen, announcement: Megaphone,
};

/** In-page categories with how many results each holds under the current search and filters. */
export default function CategoryNav({ label, current, items }: { label: string; current: CategoryKey; items: { key: CategoryKey; label: string; count: number; href: string }[] }) {
  return (
    <ScrollStrip className="tabs-x opp-cats" label={label}>
      {items.map((i) => {
        const Icon = ICONS[i.key];
        return (
          <Link key={i.key} href={i.href} className="tab-x" data-category={i.key} aria-current={current === i.key ? 'page' : undefined}>
            <Icon size={16} aria-hidden="true" />
            {i.label}
            <span className="tab-x-n">{i.count}</span>
          </Link>
        );
      })}
    </ScrollStrip>
  );
}
