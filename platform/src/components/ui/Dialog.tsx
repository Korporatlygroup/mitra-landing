'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon from './Icon';

/**
 * Native modal dialog: a centred panel on wide screens and a full-height sheet on phones (directory.css). The browser keeps focus inside,
 * closes it on Escape and returns focus to the control that opened it. `footer` stays visible while the body scrolls.
 */
export default function Dialog({ open, onClose, title, closeLabel, footer, children, className }: { open: boolean; onClose: () => void; title: string; closeLabel: string; footer?: ReactNode; children: ReactNode; className?: string }) {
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
      className={`dlg${className ? ` ${className}` : ''}`}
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
        <div className="dlg-box">
          <div className="dlg-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="dlg-x" aria-label={closeLabel} onClick={onClose}>
              <Icon name="x" size={20} />
            </button>
          </div>
          <div className="dlg-body">{children}</div>
          {footer ? <div className="dlg-foot">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
