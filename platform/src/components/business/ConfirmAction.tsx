'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { FormMessage } from '@/components/ActionForm';
import { Dialog } from '@/components/ui/Overlay';
import { idle, type FormState } from '@/lib/form-state';

interface Props {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  /** Text of the button that opens the question. */
  label: string;
  title: string;
  /** What will happen, in one or two plain sentences. */
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  /** Classes of the opening button, when the default small button is too quiet. */
  buttonClass?: string;
  /** Hidden fields for the server action. */
  children: ReactNode;
}

/** A button that asks before it acts. The server action and the database still check every permission. */
export default function ConfirmAction({ action, label, title, text, confirmLabel, cancelLabel, danger = true, buttonClass, children }: Props) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await action(prev, fd);
    if (result.status === 'success') setOpen(false);
    return result;
  }, idle);
  return (
    <>
      <button type="button" className={buttonClass ?? `btn btn-sm ${danger ? 'btn-danger' : 'btn-secondary'}`} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} closeLabel={cancelLabel}>
        <p style={{ margin: 0 }}>{text}</p>
        <FormMessage state={state} />
        <form action={formAction} className="btn-row">
          {children}
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)} data-autofocus>
            {cancelLabel}
          </button>
          <button type="submit" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={pending} aria-busy={pending}>
            {confirmLabel}
          </button>
        </form>
      </Dialog>
    </>
  );
}
