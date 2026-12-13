'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Dialog } from '@/components/ui/Overlay';

const noop = () => () => {};

/** Opens the quotation editor (a server-rendered form passed as children) in a focused dialog, so it never fills the chat. */
export default function QuoteDialog({ buttonLabel, title, hint, closeLabel, defaultOpen = false, children }: { buttonLabel: string; title: string; hint: string; closeLabel: string; defaultOpen?: boolean; children: ReactNode }) {
  // `defaultOpen`: the full quotation page links here with ?edit=1 ("Prepare a revised quotation").
  // It opens only once the page runs in the browser (the dialog is a portal), so server and client render the same first.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const [manual, setOpen] = useState<boolean | null>(null);
  const open = manual ?? (defaultOpen && mounted);
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        {buttonLabel}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} closeLabel={closeLabel}>
        <p className="mut">{hint}</p>
        {children}
      </Dialog>
    </>
  );
}
