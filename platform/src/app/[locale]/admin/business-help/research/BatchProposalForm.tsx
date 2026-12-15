'use client';

import { useActionState, useState } from 'react';
import { decideProgrammeProposals, type ProposalBatchResult } from './proposal-actions';

const initial: ProposalBatchResult = { approved: [], exceptions: [] };

export default function BatchProposalForm({ locale, proposals }: { locale: string; proposals: { id: string; name: string }[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [result, action, pending] = useActionState(decideProgrammeProposals, initial);
  if (!proposals.length) return null;
  return <section className="acard" aria-label="Navigator publication batch">
    <h2>Navigator publication batch</h2>
    <p>Inspect each proposal and its agency source. This decision creates a programme version and publishes each selected record under your identity. Failed records remain pending.</p>
    <label><input type="checkbox" checked={selected.length === proposals.length} onChange={e => setSelected(e.target.checked ? proposals.map(p => p.id) : [])}/> Select all shown proposals after inspection</label>
    {proposals.map(p => <label key={p.id} style={{ display: 'block' }}><input type="checkbox" checked={selected.includes(p.id)} onChange={e => setSelected(e.target.checked ? [...selected, p.id] : selected.filter(x => x !== p.id))}/> {p.name}</label>)}
    <form action={action}>
      <input type="hidden" name="locale" value={locale}/><input type="hidden" name="ids" value={JSON.stringify(selected)}/>
      <label>Publication decision and source evidence checked<input name="reason" minLength={8} maxLength={1000} required/></label>
      <button className="btn btn-primary" disabled={pending || !selected.length}>Approve {selected.length} selected programmes</button>
    </form>
    {(result.approved.length > 0 || result.exceptions.length > 0) && <div role="status">{result.approved.length} approved; {result.exceptions.length} exceptions.
      {result.exceptions.length > 0 && <details><summary>Inspect exceptions</summary><ul>{result.exceptions.map(x => <li key={x.id}>{x.id}: {x.reason}</li>)}</ul></details>}
    </div>}
  </section>;
}
