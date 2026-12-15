'use client';

import { useActionState } from 'react';
import { stageVerifiedProgrammeBatch, type BatchResult } from './batch-actions';

const initial: BatchResult = { staged: [], exceptions: [] };

export default function BatchProgrammeForm({ locale, release, ids }: { locale: string; release: string; ids: string[] }) {
  const [result, action, pending] = useActionState(stageVerifiedProgrammeBatch, initial);
  if (!ids.length) return null;
  return <section className="acard" aria-label="Navigator batch proposal">
    <h2>Prepare verified programmes for Navigator review</h2>
    <p>Stages up to {ids.length} verified records as proposals. It does not publish them or add research rules to matching. Records with duplicate names or unclear official-source mappings are held for individual reconciliation.</p>
    <form action={action}>
      <input type="hidden" name="locale" value={locale}/>
      <input type="hidden" name="release" value={release}/>
      <input type="hidden" name="ids" value={JSON.stringify(ids)}/>
      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? 'Preparing…' : 'Prepare batch proposals'}</button>
    </form>
    {(result.staged.length > 0 || result.exceptions.length > 0) && <div role="status" aria-live="polite">
      <p>{result.staged.length} proposals prepared; {result.exceptions.length} exceptions.</p>
      {result.exceptions.length > 0 && <details><summary>Inspect exceptions</summary><ul>{result.exceptions.map(x => <li key={x.id}>{x.id}: {x.reason}</li>)}</ul></details>}
    </div>}
  </section>;
}
