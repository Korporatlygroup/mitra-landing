'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type KeyboardEvent } from 'react';
import Icon from '@/components/ui/Icon';
import type { CountryOption } from '@/lib/countries';

/**
 * Searchable country list (ARIA combobox with a listbox). Typing filters by the name in the current language, the English name or the code.
 * Posts the chosen code in a hidden field called `name`; text that was not chosen from the list is put back on leaving the field.
 */
export default function CountryPicker({ id, name, label, options, value, onChange, hint, extra }: { id: string; name?: string; label: string; options: CountryOption[]; value: string; onChange?: (code: string) => void; hint?: string; extra?: { code: string; name: string } }) {
  const t = useTranslations('uiDir');
  const all: CountryOption[] = extra ? [{ ...extra, en: extra.name }, ...options] : options;
  const [code, setCode] = useState(value);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const current = all.find((o) => o.code === code)?.name ?? '';
  const needle = (text ?? '').trim().toLowerCase();
  const starts = (o: CountryOption) => o.name.toLowerCase().startsWith(needle) || o.en.toLowerCase().startsWith(needle);
  const shown = needle === '' ? all : all.filter((o) => o.name.toLowerCase().includes(needle) || o.en.toLowerCase().includes(needle) || o.code.toLowerCase() === needle).sort((a, b) => Number(starts(b)) - Number(starts(a)));

  const show = () => {
    if (open) return;
    setOpen(true);
    setText('');
    setActive(Math.max(0, all.findIndex((o) => o.code === code)));
  };
  const close = () => {
    setOpen(false);
    setText(null);
  };
  const choose = (o: CountryOption) => {
    setCode(o.code);
    close();
    if (o.code !== code) onChange?.(o.code);
  };
  const move = (i: number) => {
    const n = Math.min(shown.length - 1, Math.max(0, i));
    setActive(n);
    list.current?.children[n]?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) move(active + (e.key === 'ArrowDown' ? 1 : -1));
      else show();
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (shown[active]) choose(shown[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  };

  return (
    <div className="field combo">
      <label htmlFor={id}>{label}</label>
      {hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {name ? <input type="hidden" name={name} value={code} /> : null}
      <div className="combo-box">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${id}-${shown[active].code || 'none'}` : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          autoComplete="off"
          maxLength={60}
          placeholder={open ? current || t('countryHint') : undefined}
          value={text ?? current}
          onFocus={show}
          onClick={show}
          onBlur={close}
          onChange={(e) => {
            setOpen(true);
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
        />
        <Icon name="chevron" size={16} />
        <ul id={`${id}-list`} ref={list} role="listbox" aria-label={label} hidden={!open || shown.length === 0}>
          {open
            ? shown.map((o, i) => (
                <li
                  key={o.code}
                  id={`${id}-${o.code || 'none'}`}
                  role="option"
                  aria-selected={o.code === code}
                  className={i === active ? 'on' : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  {o.name}
                  {o.code === code ? <Icon name="check" size={16} /> : null}
                </li>
              ))
            : null}
        </ul>
        {open && shown.length === 0 ? (
          <p className="combo-none" role="status">
            {t('countryNone')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
