'use client';

import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { saveLanguagePreferenceAction } from '@/app/[locale]/account/actions';
import { LOCALES, LOCALE_COOKIE, LOCALE_NAMES, type AppLocale } from '@/i18n/locales';
import { usePathname, useRouter } from '@/i18n/navigation';

function rememberLocale(next: AppLocale) {
  document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
}

/** Floating language selector: a globe button, bottom-right on every screen size, opening a small menu of the four languages. */
export default function LanguageFab({ label, signedIn }: { label: string; signedIn: boolean }) {
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    (items().find((el) => el.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus();
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function choose(next: AppLocale) {
    setOpen(false);
    if (next === locale) return;
    rememberLocale(next);
    if (signedIn) void saveLanguagePreferenceAction(next);
    router.replace(search ? `${pathname}?${search}` : pathname, { locale: next });
  }

  return (
    <div ref={root} className="lang-fab" data-open={open ? 'true' : 'false'}>
      <ul id={menuId} role="menu" aria-label={label} className="lang-fab-menu" data-state={open ? 'open' : 'closed'} inert={!open}>
          {LOCALES.map((l) => (
            <li key={l} role="none">
              <button type="button" role="menuitemradio" aria-checked={l === locale} lang={l} className="lang-fab-item" onClick={() => choose(l)}>
                <span>{LOCALE_NAMES[l]}</span>
                {l === locale ? <span aria-hidden="true">✓</span> : null}
              </button>
            </li>
          ))}
      </ul>
      <button ref={(el) => { button.current = el; el?.setAttribute('data-hydrated', 'true'); }} type="button" className="lang-fab-btn" aria-label={`${label}: ${LOCALE_NAMES[locale]}`} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((o) => !o)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z" />
        </svg>
      </button>
    </div>
  );
}
