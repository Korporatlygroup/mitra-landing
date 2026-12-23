'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** A small localStorage-backed list that is safe to render on the server (empty there) and stays in step across tabs. Nothing is sent anywhere. */
const EVENT = 'inok-local-store';
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(EVENT, cb); };
};

export function useLocalList<T>(key: string, keep: (x: unknown) => x is T): [T[], (next: T[]) => void] {
  const raw = useSyncExternalStore(subscribe, () => { try { return window.localStorage.getItem(key) ?? '[]'; } catch { return '[]'; } }, () => '[]');
  const list = useMemo(() => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter(keep) : []; } catch { return []; } }, [raw, keep]);
  const set = useCallback((next: T[]) => {
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable: nothing is remembered */ }
    window.dispatchEvent(new Event(EVENT));
  }, [key]);
  return [list, set];
}
