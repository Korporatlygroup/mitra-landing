'use client';

import { useState, type ReactNode } from 'react';

/**
 * "Send" always sends the saved draft, so it is blocked while the editor holds changes that are not saved yet. `savedKey` changes after
 * every successful save, which unblocks it; a failed save keeps it blocked.
 */
export default function UnsavedGuard({ savedKey, message, editor, children }: { savedKey: string; message: string; editor: ReactNode; children: ReactNode }) {
  const [editedKey, setEditedKey] = useState<string | null>(null);
  const dirty = editedKey === savedKey;
  const edited = () => setEditedKey(savedKey);
  return (
    <>
      <div onInput={edited} onChange={edited}>{editor}</div>
      {children ? (
        <>
          {dirty ? <p className="message message-error" role="status">{message}</p> : null}
          <fieldset disabled={dirty} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>{children}</fieldset>
        </>
      ) : null}
    </>
  );
}
