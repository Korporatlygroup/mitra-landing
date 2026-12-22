'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import Icon from '@/components/ui/Icon';
import { MAX_BUSINESS_CATEGORIES, type CategoryGroup } from '@/lib/category-ui';
import CategoryDialog from './CategoryDialog';
import CategorySelect from './CategorySelect';
import { OtherSpecifyField } from './OtherSpecify';
import { OTHER_CATEGORY } from '@/lib/category';

const STATUSES = ['not_provided', 'certified_declared', 'self_declared_suitable', 'not_halal'] as const;

export interface HalalValues {
  status: string;
  issuer: string | null;
  certRef: string | null;
  expiry: string | null;
}

/**
 * Categories of a business: the main one (native list, posts `category_slug`) and up to two others (posts `extra_categories`, comma separated).
 * When any of them is food-related the halal declaration appears. The database applies the same rules again.
 */
export default function BusinessCategoryFields({ groups, initial, label, chooseLabel, halal, other, primaryHint, tagsLabel, tagsHelp }: { groups: CategoryGroup[]; initial: string[]; label: string; chooseLabel: string; halal: HalalValues; other?: string | null; primaryHint?: string; tagsLabel?: string; tagsHelp?: string }) {
  const t = useTranslations('uiDir');
  const [slugs, setSlugs] = useState(initial);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(halal.status);
  const select = useRef<HTMLSelectElement>(null);
  const all = groups.flatMap((g) => g.items);
  const primary = slugs[0] ?? '';
  const extras = slugs.slice(1);
  const food = slugs.some((s) => all.find((c) => c.slug === s)?.halal);
  const nameOf = (s: string) => all.find((c) => c.slug === s)?.name ?? s;

  const setPrimary = (slug: string) => setSlugs(slug ? [slug, ...extras.filter((x) => x !== slug)] : []);
  const apply = (picked: string[]) => {
    // Keep the main category first while it is still chosen.
    setSlugs(picked.includes(primary) ? [primary, ...picked.filter((x) => x !== primary)] : picked);
    setOpen(false);
    // The live preview card listens to the list's change event.
    window.setTimeout(() => select.current?.dispatchEvent(new Event('change', { bubbles: true })), 0);
  };

  return (
    <>
      <div className="field">
        <label htmlFor="category_slug">{label}</label>
        {primaryHint ? (
          <p className="hint" id="category_slug-hint">
            {primaryHint}
          </p>
        ) : null}
        <CategorySelect ref={select} id="category_slug" name="category_slug" required groups={groups} empty={chooseLabel} value={primary} onChange={(e) => setPrimary(e.target.value)} />
      </div>
      <div className="field">
        <span className="field-label" id="extra-cats-l">
          {tagsLabel ?? t('moreCategories', { n: MAX_BUSINESS_CATEGORIES - 1 })}
        </span>
        <p className="hint">{tagsHelp ?? t('moreHelp')}</p>
        <input type="hidden" name="extra_categories" value={extras.join(',')} />
        {extras.length > 0 ? (
          <ul className="pill-list" aria-labelledby="extra-cats-l">
            {extras.map((s) => (
              <li key={s}>
                <button type="button" className="pill-x" aria-label={t('removeCategory', { name: nameOf(s) })} onClick={() => setSlugs(slugs.filter((x) => x !== s))}>
                  {nameOf(s)}
                  <Icon name="x" size={14} stroke={2.4} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <button type="button" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>
          <Icon name="grid" size={16} />
          {t('addCategory')}
        </button>
        <CategoryDialog open={open} groups={groups} selected={slugs} max={MAX_BUSINESS_CATEGORIES} showMax onApply={apply} onClose={() => setOpen(false)} />
      </div>
      {slugs.includes(OTHER_CATEGORY) ? <OtherSpecifyField id="category_other" defaultValue={other} /> : null}
      {food ? (
        <fieldset className="halal-fields" data-testid="halal-fields">
          <legend>{t('halalLegend')}</legend>
          <p className="hint">{t('halalHelp')}</p>
          <div className="field">
            <label htmlFor="halal_status">{t('halalTitle')}</label>
            <select id="halal_status" name="halal_status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`halalOption.${s}`)}
                </option>
              ))}
            </select>
          </div>
          {status === 'certified_declared' ? (
            <>
              <div className="field">
                <label htmlFor="halal_issuer">
                  {t('halalIssuer')} ({t('optional')})
                </label>
                <input id="halal_issuer" name="halal_issuer" type="text" maxLength={120} defaultValue={halal.issuer ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="halal_cert_ref">
                  {t('halalRef')} ({t('optional')})
                </label>
                <input id="halal_cert_ref" name="halal_cert_ref" type="text" maxLength={60} defaultValue={halal.certRef ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="halal_expiry">
                  {t('halalExpiry')} ({t('optional')})
                </label>
                <input id="halal_expiry" name="halal_expiry" type="date" defaultValue={halal.expiry ?? ''} />
              </div>
            </>
          ) : null}
        </fieldset>
      ) : null}
    </>
  );
}
