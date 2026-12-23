'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import CategoryDialog from '@/components/directory/CategoryDialog';
import FilterPanel from '@/components/shared/FilterPanel';
import Icon from '@/components/ui/Icon';
import { useRouter } from '@/i18n/navigation';
import type { CategoryGroup } from '@/lib/category-ui';
import { MARKET_AVAILABILITY, MARKET_KINDS, MARKET_PRICES, marketQuery, type MarketFilters } from '@/lib/market';
import { MY_STATES } from '@/lib/my-states';

const MAX_CATEGORIES = 8;

/**
 * Marketplace search and filters. Every choice goes into the address (and back to page 1), so a search can be shared and Back works.
 * On phones the filters sit behind one "Filters" button and open as a sheet with a "Show N results" button. Before the page has
 * hydrated this is a plain GET form.
 */
export default function MarketSearch({ filters, groups, total }: { filters: MarketFilters; groups: CategoryGroup[]; total: number }) {
  const t = useTranslations('mkt.filters');
  const td = useTranslations('dir');
  const tu = useTranslations('uiDir');
  const router = useRouter();
  const [q, setQ] = useState(filters.q ?? '');
  const [seen, setSeen] = useState(filters.q ?? '');
  if (seen !== (filters.q ?? '')) {
    setSeen(filters.q ?? '');
    setQ(filters.q ?? '');
  }
  const [open, setOpen] = useState(false);
  const go = (change: Partial<MarketFilters>) => router.push(`/marketplace${marketQuery({ ...filters, q: q.trim() || undefined, page: 1, ...change })}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go({});
  };
  const n = filters.categories.length;
  const activeCount = n + (filters.state ? 1 : 0) + (filters.kind ? 1 : 0) + (filters.price ? 1 : 0) + (filters.availability ? 1 : 0);

  return (
    <form method="get" action="" className="dirx-search mk-search" role="search" aria-label={t('label')} onSubmit={submit}>
      <div className="dirx-q">
        <Icon name="search" size={20} />
        <label className="sr" htmlFor="mk-q">
          {t('q')}
        </label>
        <input id="mk-q" name="q" type="search" value={q} maxLength={80} placeholder={t('qPlaceholder')} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn btn-primary">
          {td('search')}
        </button>
      </div>
      {filters.categories.map((c) => (
        <input key={c} type="hidden" name="category" value={c} />
      ))}
      <FilterPanel autoSubmit={false} label={t('filters')} count={activeCount} applyLabel={t('show', { n: total })} clearLabel={tu('clearAll')} clearHref="/marketplace" closeLabel={t('close')}>
        <div className="dirx-filters">
          <div className="field">
            <label htmlFor="mk-kind">{t('kind')}</label>
            <select id="mk-kind" name="kind" value={filters.kind ?? ''} onChange={(e) => go({ kind: (e.target.value || undefined) as MarketFilters['kind'] })}>
              <option value="">{t('kindAll')}</option>
              {MARKET_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mk-state">{td('state')}</label>
            <select id="mk-state" name="state" value={filters.state ?? ''} onChange={(e) => go({ state: e.target.value || undefined })}>
              <option value="">{td('anyState')}</option>
              {MY_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field-label" id="mk-cats-l">
              {tu('categories')}
            </span>
            <button type="button" id="mk-cats" className="dirx-pick" aria-haspopup="dialog" aria-labelledby="mk-cats-l mk-cats" onClick={() => setOpen(true)}>
              <span>{n === 0 ? tu('viewAll') : tu('selectedCount', { n })}</span>
              <Icon name="grid" size={16} />
            </button>
          </div>
          <div className="field">
            <label htmlFor="mk-price">{t('price')}</label>
            <select id="mk-price" name="price" value={filters.price ?? ''} onChange={(e) => go({ price: (e.target.value || undefined) as MarketFilters['price'] })}>
              <option value="">{t('priceAll')}</option>
              {MARKET_PRICES.map((p) => (
                <option key={p} value={p}>
                  {t(`prices.${p}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mk-avail">{t('availability')}</label>
            <select id="mk-avail" name="availability" value={filters.availability ?? ''} onChange={(e) => go({ availability: (e.target.value || undefined) as MarketFilters['availability'] })}>
              <option value="">{t('availabilityAll')}</option>
              {MARKET_AVAILABILITY.map((a) => (
                <option key={a} value={a}>
                  {t(`avails.${a}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mk-sort">{t('sort')}</label>
            <select id="mk-sort" name="sort" value={filters.sort ?? ''} onChange={(e) => go({ sort: (e.target.value || undefined) as MarketFilters['sort'] })}>
              <option value="">{t('sorts.new')}</option>
              <option value="name">{t('sorts.name')}</option>
              <option value="price_asc">{t('sorts.price_asc')}</option>
              <option value="price_desc">{t('sorts.price_desc')}</option>
            </select>
          </div>
        </div>
      </FilterPanel>
      <CategoryDialog
        open={open}
        groups={groups}
        selected={filters.categories}
        max={MAX_CATEGORIES}
        onClose={() => setOpen(false)}
        onApply={(categories) => {
          setOpen(false);
          go({ categories });
        }}
      />
    </form>
  );
}
