'use client';

import { useLayoutEffect, useRef } from 'react';

/**
 * Opens a conversation at its latest message. On wide screens the message list scrolls inside its own pane; on phones the page scrolls
 * and the composer is fixed above the tab bar, so the page itself is moved to the end. Does nothing when the person asked for earlier
 * messages (`skip`), so reading history is never interrupted.
 */
export default function ScrollToLatest({ skip = false }: { skip?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (skip) return;
    const pane = ref.current?.closest<HTMLElement>('.msg-body');
    if (!pane) return;
    const inPane = window.matchMedia('(min-width: 900px)').matches;
    const go = () => (inPane ? (pane.scrollTop = pane.scrollHeight) : window.scrollTo({ top: document.documentElement.scrollHeight }));
    go();
    const raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [skip]);
  return <span ref={ref} aria-hidden="true" />;
}
