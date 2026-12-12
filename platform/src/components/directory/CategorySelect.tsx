import type { ComponentProps } from 'react';
import type { CategoryGroup } from '@/lib/category-ui';

/** Native single-choice list of every category, grouped by industry (works without JavaScript). `empty` is the first, blank option. */
export default function CategorySelect({ groups, empty, ...rest }: { groups: CategoryGroup[]; empty?: string } & ComponentProps<'select'>) {
  return (
    <select {...rest}>
      {empty !== undefined ? <option value="">{empty}</option> : null}
      {groups.map((g) => (
        <optgroup key={g.slug} label={g.name}>
          {g.items.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
