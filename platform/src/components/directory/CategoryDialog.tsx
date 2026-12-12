'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import Icon from '@/components/ui/Icon';
import type { CategoryGroup } from '@/lib/category-ui';

interface Props {
  groups: CategoryGroup[];
  selected: string[];
  /** Most categories that may be ticked; the rest are disabled once reached. */
  max: number;
  showMax?: boolean;
  onApply: (slugs: string[]) => void;
  onClose: () => void;
}

/** All categories by industry group, with search, several choices, Clear and Apply. Shared by the directory and the business forms. */
export default function CategoryDialog({ open, ...props }: Props & { open: boolean }) {
  return open ? <Body {...props} /> : null;
}

function Body({ groups, selected, max, showMax, onApply, onClose }: Props) {
  const t = useTranslations('uiDir');
  const [picked, setPicked] = useState(selected);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, items: needle === '' || g.name.toLowerCase().includes(needle) ? g.items : g.items.filter((c) => c.name.toLowerCase().includes(needle) || c.alt?.includes(needle)) }))
    .filter((g) => g.items.length > 0);
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : p.length < max ? [...p, slug] : p));
  const count = showMax ? t('selectedOf', { n: picked.length, max }) : t('selectedCount', { n: picked.length });

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('dialogTitle')}
      closeLabel={t('close')}
      className="cat-dlg"
      footer={
        <>
          <span className="dlg-count" aria-live="polite">
            {count}
          </span>
          <button type="button" className="btn btn-secondary" onClick={() => setPicked([])} disabled={picked.length === 0}>
            {t('clear')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onApply(picked)}>
            {t('apply')}
          </button>
        </>
      }
    >
      <label className="cat-dlg-search">
        <Icon name="search" size={18} />
        <span className="sr">{t('dialogSearch')}</span>
        <input
          type="search"
          value={q}
          maxLength={60}
          autoComplete="off"
          placeholder={t('dialogSearch')}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
      </label>
      {shown.length === 0 ? (
        <p role="status" className="mut">
          {t('dialogNone')}
        </p>
      ) : (
        shown.map((g) => (
          <fieldset key={g.slug} className="cat-dlg-group">
            <legend>{g.name}</legend>
            <div className="cat-dlg-items">
              {g.items.map((c) => {
                const on = picked.includes(c.slug);
                return (
                  <label key={c.slug} className="cat-opt">
                    <input type="checkbox" checked={on} disabled={!on && picked.length >= max} onChange={() => toggle(c.slug)} value={c.slug} />
                    <span>{c.name}</span>
                    {c.n ? <span className="cat-n">{c.n}</span> : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))
      )}
    </Dialog>
  );
}
