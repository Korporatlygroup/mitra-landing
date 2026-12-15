'use client';

import { useActionState, useState } from 'react';
import { approveActionBatch, type ActionBatchResult } from './action-batch-actions';

const initial: ActionBatchResult = { approved: [], exceptions: [] };

export default function BatchActionForm({ locale, actions }: { locale: string; actions: { release: string; id: string; label: string; url: string }[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [result, action, pending] = useActionState(approveActionBatch, initial);
  if (!actions.length) return null;
  return <section className="acard" aria-label="Official action batch">
    <h2>Official action links</h2><p>Open and inspect each destination, role and deadline before selecting it. The database checks its source, parent publication and independent reviewer.</p>
    <label><input type="checkbox" checked={selected.length === actions.length} onChange={e => setSelected(e.target.checked ? actions.map(a => a.id) : [])}/> Select all shown after inspection</label>
    {actions.map(a => <label key={a.id} style={{ display: 'block' }}><input type="checkbox" checked={selected.includes(a.id)} onChange={e => setSelected(e.target.checked ? [...selected, a.id] : selected.filter(x => x !== a.id))}/> {a.label} · {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.url}</a> : 'No safe official URL'}</label>)}
    <form action={action}>
      <input type="hidden" name="locale" value={locale}/><input type="hidden" name="items" value={JSON.stringify(actions.filter(a => selected.includes(a.id)).map(a => ({ release: a.release, id: a.id })))}/>
      <label>Destination evidence checked<input name="reason" minLength={8} maxLength={1000} required/></label>
      <label>Valid through<input name="reviewUntil" type="date" required/></label>
      <button className="btn btn-primary" disabled={pending || !selected.length}>Approve {selected.length} action links</button>
    </form>
    {(result.approved.length > 0 || result.exceptions.length > 0) && <div role="status">{result.approved.length} approved; {result.exceptions.length} exceptions.
      {result.exceptions.length > 0 && <details><summary>Inspect exceptions</summary><ul>{result.exceptions.map(x => <li key={x.id}>{x.id}: {x.reason}</li>)}</ul></details>}
    </div>}
  </section>;
}
