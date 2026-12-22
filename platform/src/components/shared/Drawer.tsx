'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * A side sheet (a bottom sheet on phones) on the native modal <dialog>: the browser keeps focus inside, closes it on Escape and
 * `trigger` focus returns to the control that opened it. Use it for secondary tasks (filters, a quick form) that should not leave the page.
 */
export default function Drawer({ open, onClose, title, closeLabel, footer, children, side = 'right' }: { open: boolean; onClose: () => void; title: string; closeLabel: string; footer?: ReactNode; children: ReactNode; side?: 'right' | 'left' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    if (!d.open) d.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      if (d.open) d.close();
      trigger?.focus?.();
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`drw drw-${side}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open ? (
        <div className="drw-box">
          <div className="drw-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="drw-x" aria-label={closeLabel} onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="drw-body">{children}</div>
          {footer ? <div className="drw-foot">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
