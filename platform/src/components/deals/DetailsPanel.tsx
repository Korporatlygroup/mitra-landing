'use client';

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import Icon from '@/components/ui/Icon';

/** From this width the details stand beside the thread; below it they open over the page, so the thread never gets narrower. */
const DOCKED = '(min-width: 1440px)';
const KEY = 'inok.deals.details';
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(DOCKED);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const storedClosed = () => {
  try {
    return localStorage.getItem(KEY) === 'closed';
  } catch {
    return false; // storage can be blocked
  }
};

interface Details { open: boolean; docked: boolean; setOpen: (v: boolean) => void; toggleRef: RefObject<HTMLButtonElement | null> }
const Ctx = createContext<Details | null>(null);
const useDetails = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('DealWorkspace is missing');
  return c;
};

/**
 * The conversation workspace. It holds whether the details are open: beside the thread on wide screens (open unless this browser closed
 * them before), over the page on smaller ones (always closed at first).
 */
export function DealWorkspace({ children }: { children: ReactNode }) {
  const docked = useSyncExternalStore(subscribe, () => window.matchMedia(DOCKED).matches, () => false);
  const closedBefore = useSyncExternalStore(subscribe, storedClosed, () => false);
  const [beside, setBeside] = useState<boolean | null>(null);
  const [over, setOver] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const open = docked ? (beside ?? !closedBefore) : over;
  const setOpen = (v: boolean) => {
    if (!docked) return setOver(v);
    setBeside(v);
    try {
      localStorage.setItem(KEY, v ? 'open' : 'closed');
    } catch {
      /* ignore */
    }
  };
  return (
    <Ctx.Provider value={{ open, docked, setOpen, toggleRef }}>
      <div className={`dw has-active${open && docked ? ' has-panel' : ''}`}>{children}</div>
    </Ctx.Provider>
  );
}

/** The button in the conversation header. */
export function DetailsToggle({ showLabel, hideLabel }: { showLabel: string; hideLabel: string }) {
  const { open, setOpen, toggleRef } = useDetails();
  return (
    <button ref={toggleRef} type="button" className="btn btn-secondary btn-sm dw-toggle" aria-expanded={open} aria-controls="deal-panel-body" onClick={() => setOpen(!open)}>
      {open ? hideLabel : showLabel}
    </button>
  );
}

export default function DetailsPanel({ title, hideLabel, children }: { title: string; hideLabel: string; children: ReactNode }) {
  const { open, docked, setOpen, toggleRef } = useDetails();
  const closeRef = useRef<HTMLButtonElement>(null);
  const over = open && !docked;
  useEffect(() => {
    if (over) closeRef.current?.focus();
  }, [over]);
  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };
  return (
    <aside id="deal-panel-body" className={`deal-panel dpanel${docked ? '' : ' is-over'}`} aria-label={title} hidden={!open} onKeyDown={(e) => { if (over && e.key === 'Escape') close(); }}>
      <div className="dpanel-top">
        <h2>{title}</h2>
        {docked ? null : <button ref={closeRef} type="button" className="btn btn-secondary btn-sm" aria-label={hideLabel} onClick={close}><Icon name="x" size={16} /></button>}
      </div>
      {children}
    </aside>
  );
}
