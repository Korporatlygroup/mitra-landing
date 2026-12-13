'use client';

import { useTranslations } from 'next-intl';
import { useState, type ComponentProps } from 'react';
import type { CategoryGroup } from '@/lib/category-ui';
import { OTHER_CATEGORY } from '@/lib/category';
import CategorySelect from './CategorySelect';

/**
 * "Please specify" for an "Other" category. Render it only while "Other" is chosen. The text is stored as a custom tag beside
 * the category; it never creates a category. The server must check it again (2 to 80 characters).
 */
export function OtherSpecifyField({ id, name = 'category_other', defaultValue, required = true }: { id: string; name?: string; defaultValue?: string | null; required?: boolean }) {
  const t = useTranslations('uiDir');
  return (
    <div className="field">
      <label htmlFor={id}>{t('specifyOther')}</label>
      <p className="hint" id={`${id}-hint`}>
        {t('specifyOtherHint')}
      </p>
      <input id={id} name={name} type="text" required={required} minLength={2} maxLength={80} defaultValue={defaultValue ?? ''} aria-describedby={`${id}-hint`} />
    </div>
  );
}

type Props = Omit<ComponentProps<typeof CategorySelect>, 'value' | 'defaultValue' | 'onChange' | 'groups'> & {
  groups: CategoryGroup[];
  id: string;
  defaultValue?: string;
  /** Name of the "please specify" input, and what was saved before. */
  otherName?: string;
  defaultOther?: string | null;
  otherRequired?: boolean;
};

/** A category list that asks "please specify" when "Other" is chosen. Use inside a <div className="field"> with its label. */
export default function CategorySelectWithOther({ groups, id, defaultValue, otherName = 'category_other', defaultOther, otherRequired, ...rest }: Props) {
  const all = groups.flatMap((g) => g.items);
  const [slug, setSlug] = useState(defaultValue ?? (rest.empty === undefined ? (all[0]?.slug ?? '') : ''));
  return (
    <>
      <CategorySelect {...rest} id={id} groups={groups} value={slug} onChange={(e) => setSlug(e.target.value)} />
      {slug === OTHER_CATEGORY ? <OtherSpecifyField id={`${id}-other`} name={otherName} defaultValue={defaultOther} required={otherRequired} /> : null}
    </>
  );
}
