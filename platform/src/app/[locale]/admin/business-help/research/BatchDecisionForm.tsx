'use client';

import { useActionState, useState } from 'react';
import { reviewResearchBatch, type BatchDecisionResult } from './actions';

const initial: BatchDecisionResult = { accepted: [], exceptions: [] };

export default function BatchDecisionForm({ locale, release, kind, state, records, canReview, canPublish }: {
  locale: string; release: string; kind: string; state: string; records: { id: string; title: string }[]; canReview: boolean; canPublish: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [result, action, pending] = useActionState(reviewResearchBatch, initial);
  const decision = state === 'verified' && canPublish && kind !== 'programme' && kind !== 'watchlist' ? 'published'
    : state === 'awaiting_verification' && canReview ? 'verified' : null;
  if (!decision || !records.length) return null;
  return <section className="acard" aria-label="Batch evidence review">
    <h2>{decision === 'published' ? 'Publish reviewed batch' : 'Verify evidence batch'}</h2>
    <p>Inspect each record and its official sources before selecting it. The database records a separate decision for every selected record and requires a different publisher for publication.</p>
    <label><input type="checkbox" checked={selected.length === records.length} onChange={e => setSelected(e.target.checked ? records.map(r => r.id) : [])}/> Select all shown records after inspection</label>
    <div style={{ maxHeight: 230, overflowY: 'auto', display: 'grid', gap: 6 }}>
      {records.map(r => <label key={r.id}><input type="checkbox" checked={selected.includes(r.id)} onChange={e => setSelected(e.target.checked ? [...selected, r.id] : selected.filter(x => x !== r.id))}/> {r.title} · {r.id}</label>)}
    </div>
    <form action={action} style={{ display: 'grid', gap: 10, maxWidth: 650 }}>
      <input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={release}/>
      <input type="hidden" name="kind" value={kind}/><input type="hidden" name="disposition" value={decision}/>
      <input type="hidden" name="ids" value={JSON.stringify(selected)}/>
      <label>Evidence checked and decision reason<textarea name="reason" minLength={8} maxLength={1000} required/></label>
      {decision === 'published' && <label>Review valid through<input name="reviewUntil" type="date" required/></label>}
      <button className="btn btn-primary" type="submit" disabled={pending || selected.length === 0}>{pending ? 'Saving…' : `Record ${selected.length} decisions`}</button>
    </form>
    {(result.accepted.length > 0 || result.exceptions.length > 0) && <div role="status" aria-live="polite">
      <p>{result.accepted.length} saved; {result.exceptions.length} held.</p>
      {result.exceptions.length > 0 && <details><summary>Exceptions</summary><ul>{result.exceptions.map(x => <li key={x.id}>{x.id}: {x.reason}</li>)}</ul></details>}
    </div>}
  </section>;
}
