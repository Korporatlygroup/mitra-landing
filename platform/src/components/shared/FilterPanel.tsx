'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The filter fields of a GET search form. On wide screens they sit inline and a change submits the form at once (the results update
 * without pressing a button). On phones they collapse behind a "Filters" button and open as a bottom sheet with an Apply button, so
 * the results are not rebuilt under the visitor's thumb on every tap. The fields stay in the form either way: with JavaScript off the
 * page still works (Apply submits).
 */
export default function FilterPanel({ children, label, count, applyLabel, clearLabel, clearHref, closeLabel, autoSubmit = true }: { children: ReactNode; label: string; count: number; applyLabel: string; clearLabel: string; clearHref?: string; closeLabel: string; autoSubmit?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('select, input, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Escape inside a dialog or list opened from the sheet closes that, not the sheet.
      if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as Element).closest?.('dialog[open], [aria-expanded="true"]')) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
      button.current?.focus();
    };
  }, [open]);

  return (
    <div className="fp">
      <button ref={button} type="button" className="btn btn-secondary btn-sm fp-toggle" aria-expanded={open} aria-controls="fp-sheet" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={16} aria-hidden="true" />
        {label}
        {count > 0 ? <span className="fp-n">{count}</span> : null}
      </button>
      {open ? <div className="fp-scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <div
        id="fp-sheet"
        ref={ref}
        className="fp-sheet"
        data-open={open ? 'true' : 'false'}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? 'true' : undefined}
        aria-label={open ? label : undefined}
        onChange={(e) => {
          const el = e.target as HTMLElement;
          if (autoSubmit && el.tagName === 'SELECT' && window.matchMedia('(min-width: 900px)').matches) el.closest('form')?.requestSubmit();
        }}
      >
        <div className="fp-head">
          <strong>{label}</strong>
          <button type="button" className="fp-x" aria-label={closeLabel} onClick={() => setOpen(false)}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="fp-fields">{children}</div>
        <div className="fp-foot">
          <button type="submit" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
            {applyLabel}
          </button>
          {clearHref ? (
            <a href={clearHref} className="btn btn-ghost btn-sm">
              {clearLabel}
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
