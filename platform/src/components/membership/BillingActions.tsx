'use client';

import { useState } from 'react';
import Dialog from '@/components/ui/Dialog';
import { membershipActions, type MembershipActionKey } from '@/lib/membership/actions';

export interface BillingActionItem {
  key: MembershipActionKey;
  label: string;
  tone?: 'primary' | 'secondary' | 'danger';
}

export interface CancelCopy {
  title: string;
  body: string;
  keep: string;
  confirm: string;
}

/** Non-functional buttons behind the typed `membershipActions` interface. Cancelling asks for confirmation first. Disabled when the person may only view billing. */
export default function BillingActions({ items, cancel, disabled = false, ariaLabel }: { items: BillingActionItem[]; cancel: CancelCopy; disabled?: boolean; ariaLabel: string }) {
  const [confirming, setConfirming] = useState(false);
  const run = (key: MembershipActionKey) => {
    if (key === 'cancelMembership') setConfirming(true);
    else void membershipActions[key]();
  };
  return (
    <>
      <div className="mb-actions" role="group" aria-label={ariaLabel}>
        {items.map((i) => (
          <button key={i.key} type="button" className={`btn btn-sm ${i.tone === 'primary' ? 'btn-primary' : i.tone === 'danger' ? 'btn-danger' : 'btn-secondary'}`} disabled={disabled} onClick={() => run(i.key)}>
            {i.label}
          </button>
        ))}
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={cancel.title}
        closeLabel={cancel.keep}
        footer={
          <div className="btn-row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>{cancel.keep}</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => { setConfirming(false); void membershipActions.cancelMembership(); }}>{cancel.confirm}</button>
          </div>
        }
      >
        <p>{cancel.body}</p>
      </Dialog>
    </>
  );
}
