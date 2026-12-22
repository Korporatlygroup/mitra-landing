import { LayoutGrid, List, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import FilterPanel from './FilterPanel';

export interface Option {
  value: string;
  label: string;
}

/** A labelled filter select. The visible label is the first option's text ("All sectors"), with a screen-reader label naming the field. */
export function FilterSelect({ id, name, label, anyLabel, value, options }: { id: string; name: string; label: string; anyLabel: string; value: string; options: Option[] }) {
  return (
    <div className="sft-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} defaultValue={value} key={value} className="select-x">
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export interface ViewToggle {
  value: 'grid' | 'list';
  label: string;
  grid: { href: string; label: string };
  list: { href: string; label: string };
}

/**
 * The top of a browse page: a prominent search box, compact filters (a bottom sheet on phones), sorting and grid/list.
 * A plain GET form, so results are shareable, the back button works and it works without JavaScript.
 * Pass translated labels; `action` includes the locale prefix, `hidden` keeps parameters the form does not show.
 */
export default function SearchFilterToolbar({
  action,
  hidden,
  search,
  filters,
  filterLabels,
  sort,
  view,
}: {
  action: string;
  hidden?: Record<string, string>;
  search: { name: string; id: string; value: string; label: string; placeholder: string; submit: string };
  filters?: ReactNode;
  filterLabels?: { label: string; apply: string; clear: string; close: string; count: number; clearHref?: string };
  sort?: { id: string; name: string; label: string; value: string; options: Option[] };
  view?: ViewToggle;
}) {
  return (
    <form method="get" action={action} role="search" className="sft">
      {Object.entries(hidden ?? {}).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="sft-search">
        <Search size={18} aria-hidden="true" />
        <label className="sr" htmlFor={search.id}>
          {search.label}
        </label>
        <input id={search.id} name={search.name} type="search" maxLength={80} defaultValue={search.value} key={search.value} placeholder={search.placeholder} />
        <button type="submit" className="btn btn-primary btn-sm">
          {search.submit}
        </button>
      </div>
      <div className="sft-row">
        {filters && filterLabels ? (
          <FilterPanel label={filterLabels.label} count={filterLabels.count} applyLabel={filterLabels.apply} clearLabel={filterLabels.clear} clearHref={filterLabels.clearHref} closeLabel={filterLabels.close}>
            {filters}
          </FilterPanel>
        ) : null}
        {sort || view ? (
          <div className="sft-end">
            {sort ? (
              <div className="sft-sort">
                <label htmlFor={sort.id}>{sort.label}</label>
                <select id={sort.id} name={sort.name} defaultValue={sort.value} key={sort.value} className="select-x">
                  {sort.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {view ? (
              <div className="sft-view" role="group" aria-label={view.label}>
                <Link href={view.grid.href} aria-current={view.value === 'grid' ? 'true' : undefined} aria-label={view.grid.label} title={view.grid.label}>
                  <LayoutGrid size={18} aria-hidden="true" />
                </Link>
                <Link href={view.list.href} aria-current={view.value === 'list' ? 'true' : undefined} aria-label={view.list.label} title={view.list.label}>
                  <List size={18} aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </form>
  );
}
