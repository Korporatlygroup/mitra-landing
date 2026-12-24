'use client';

import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';
import { safePage } from '@/lib/support';

export const LAST_PAGE_KEY = 'inok:last-page';

/** Remembers, in this tab only, the page a person was on, so a report can say where the problem was. Nothing is sent from here. */
export default function LastPage() {
  const path = usePathname();
  useEffect(() => {
    if (path.startsWith('/support')) return;
    try {
      sessionStorage.setItem(LAST_PAGE_KEY, safePage(path) ?? '');
    } catch {
      // Storage switched off: the report simply has no page.
    }
  }, [path]);
  return null;
}
