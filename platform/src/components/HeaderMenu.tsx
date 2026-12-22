'use client';

import { useState, type ReactNode } from 'react';

/**
 * Public header on phones: the bar shows the logo, a quick Sign in link and a Menu button; the page links and "List your business" sit in a
 * panel the button opens. From 721px up the wrapper is transparent (display: contents) and the button is hidden, so the desktop bar is unchanged.
 */
export default function HeaderMenu({ label, quick, children }: { label: string; quick?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {quick}
      <button type="button" className="pub-menu-btn" aria-expanded={open} aria-controls="pub-collapse" onClick={() => setOpen((o) => !o)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
        <span>{label}</span>
      </button>
      <div id="pub-collapse" className="pub-collapse" data-open={open ? 'true' : 'false'}>
        {children}
      </div>
    </>
  );
}
