'use client';

import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Switch, useOverlay } from '@/components/ui/Overlay';
import Icon from '@/components/ui/Icon';
import { useRouter } from '@/i18n/navigation';
import type { CategoryGroup } from '@/lib/category-ui';
import type { CountryOption } from '@/lib/countries';
import { directoryQuery, MAX_FILTER_CATEGORIES, type DirectoryFilters } from '@/lib/directory-filters';
import { MY_STATES } from '@/lib/my-states';
import CategoryDialog from './CategoryDialog';
import CountryPicker from './CountryPicker';

/**
 * Directory search and filters. Every choice goes into the URL (and back to page 1), so results can be shared and the Back button works.
 * Before the page has hydrated it is a plain GET form.
 */
const noSubscription = () => () => {};

export default function DirectorySearch({ filters, groups, countries, total }: { filters: DirectoryFilters; groups: CategoryGroup[]; countries: CountryOption[]; total: number }) {
  const t = useTranslations();
  const router = useRouter();
  const [q, setQ] = useState(filters.q ?? '');
  // The address is the truth: a removed chip or the Back button also changes the search box.
  const [seen, setSeen] = useState(filters.q ?? '');
  if (seen !== (filters.q ?? '')) {
    setSeen(filters.q ?? '');
    setQ(filters.q ?? '');
  }
  // Phones: the filters are a drawer once the page has hydrated (before that they are part of the plain form).
  const enhanced = useSyncExternalStore(noSubscription, () => true, () => false);
  const [sheet, setSheet] = useState(false);
  const sheetRef = useOverlay(sheet, () => setSheet(false));
  const [open, setOpen] = useState(false);
  const all = groups.flatMap((g) => g.items);
  const isFood = (slugs: string[]) => slugs.some((s) => all.find((c) => c.slug === s)?.halal);
  const food = isFood(filters.categories);
  const go = (change: Partial<DirectoryFilters>) => {
    const next = { ...filters, q: q.trim() || undefined, page: 1, ...change };
    if (!isFood(next.categories)) next.halal = undefined;
    router.push(`/directory${directoryQuery(next)}`);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go({});
  };
  const n = filters.categories.length;
  const activeCount = n + (filters.country !== 'MY' ? 1 : 0) + (filters.state ? 1 : 0) + (filters.halal ? 1 : 0) + (filters.reviewed ? 1 : 0);

  return (
    <form method="get" data-enhanced={enhanced || undefined} className="dirx-search" role="search" aria-label={t('dir.searchLabel')} onSubmit={submit}>
      <div className="dirx-q">
        <Icon name="search" size={20} />
        <label className="sr" htmlFor="q">
          {t('dir.q')}
        </label>
        <input id="q" name="q" type="search" value={q} maxLength={80} placeholder={t('uiDir.searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn btn-primary">
          {t('dir.search')}
        </button>
      </div>
      {filters.categories.map((c) => (
        <input key={c} type="hidden" name="category" value={c} />
      ))}
      <button type="button" className="btn btn-secondary dirx-open" aria-expanded={sheet} aria-controls="dir-filters" onClick={() => setSheet(true)}>
        <Icon name="filter" size={18} />
        {activeCount ? t('dirx.filtersN', { n: activeCount }) : t('dirx.filters')}
      </button>
      {sheet ? <button type="button" className="dirx-scrim" tabIndex={-1} aria-label={t('dirx.closeFilters')} onClick={() => setSheet(false)} /> : null}
      <div ref={sheetRef} id="dir-filters" className={`dirx-filters${sheet ? ' is-open' : ''}`} role={sheet ? 'dialog' : undefined} aria-modal={sheet || undefined} aria-label={sheet ? t('dirx.filters') : undefined}>
        {sheet ? (
          <div className="dirx-sheet-head">
            <h2>{t('dirx.filters')}</h2>
            <button type="button" className="ib" aria-label={t('dirx.closeFilters')} onClick={() => setSheet(false)}>
              <Icon name="x" size={20} />
            </button>
          </div>
        ) : null}
        <CountryPicker id="dir-country" name="country" label={t('uiDir.country')} options={countries} value={filters.country} extra={{ code: 'all', name: t('uiDir.allCountries') }} onChange={(country) => go({ country, state: undefined })} />
        {filters.country === 'MY' ? (
          <div className="field">
            <label htmlFor="state">{t('dir.state')}</label>
            <select id="state" name="state" value={filters.state ?? ''} onChange={(e) => go({ state: e.target.value || undefined })}>
              <option value="">{t('dir.anyState')}</option>
              {MY_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="field">
          <span className="field-label" id="dir-cats-l">
            {t('uiDir.categories')}
          </span>
          <button type="button" id="dir-cats" className="dirx-pick" aria-haspopup="dialog" aria-labelledby="dir-cats-l dir-cats" onClick={() => setOpen(true)}>
            <span>{n === 0 ? t('uiDir.viewAll') : t('uiDir.selectedCount', { n })}</span>
            <Icon name="grid" size={16} />
          </button>
        </div>
        {food ? (
          <div className="field">
            <label htmlFor="halal">{t('uiDir.halal')}</label>
            <select id="halal" name="halal" value={filters.halal ?? ''} aria-describedby="halal-note" onChange={(e) => go({ halal: (e.target.value || undefined) as DirectoryFilters['halal'] })}>
              <option value="">{t('uiDir.halalAll')}</option>
              <option value="halal">{t('uiDir.halalYes')}</option>
              <option value="non_halal">{t('uiDir.halalNo')}</option>
            </select>
          </div>
        ) : null}
        <div className="dirx-switch">
          <Switch checked={filters.reviewed} onChange={(reviewed) => go({ reviewed })} label={t('dir2.reviewedOnly')} />
          <span aria-hidden="true">{t('dir2.reviewedOnly')}</span>
        </div>
        {filters.reviewed ? <input type="hidden" name="reviewed" value="1" /> : null}
        {filters.view ? <input type="hidden" name="view" value={filters.view} /> : null}
        {sheet ? (
          <button type="button" className="btn btn-primary dirx-done" onClick={() => setSheet(false)}>
            {t('dirx.showResults', { n: total })}
          </button>
        ) : null}
      </div>
      {food ? (
        <p className="hint" id="halal-note">
          {t('uiDir.halalFilterNote')}
        </p>
      ) : null}
      <CategoryDialog
        open={open}
        groups={groups}
        selected={filters.categories}
        max={MAX_FILTER_CATEGORIES}
        onClose={() => setOpen(false)}
        onApply={(categories) => {
          setOpen(false);
          go({ categories });
        }}
      />
    </form>
  );
}
