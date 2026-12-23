'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Rendered only while a file in the conversation is still being checked for viruses. Asks the page to refresh every few seconds (only while the
 * tab is visible, for at most 10 minutes) so "Scanning" turns into the file without the person reloading. Stops by itself once nothing is pending.
 */
export default function ScanWatcher() {
  const router = useRouter();
  useEffect(() => {
    const until = Date.now() + 10 * 60_000;
    const id = window.setInterval(() => {
      if (Date.now() > until) { window.clearInterval(id); return; }
      if (document.visibilityState === 'visible') router.refresh();
    }, 8000);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
