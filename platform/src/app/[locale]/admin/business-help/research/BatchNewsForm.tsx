'use client';

import { useActionState } from 'react';
import { stageAnnouncementBatch, type NewsBatchResult } from './news-actions';

const initial: NewsBatchResult = { staged: [], exceptions: [] };
export default function BatchNewsForm({ locale, release, ids }: { locale: string; release: string; ids: string[] }) {
  const [result, action, pending] = useActionState(stageAnnouncementBatch, initial);
  if (!ids.length) return null;
  return <section className="acard" aria-label="Announcement article drafts">
    <h2>Prepare News drafts</h2>
    <p>Converts {ids.length} verified research announcements into source-linked English article drafts in Business Insights. Editors must review the text and a publisher must approve publication.</p>
    <form action={action}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={release}/>
      <input type="hidden" name="ids" value={JSON.stringify(ids)}/><button className="btn btn-secondary" type="submit" disabled={pending}>{pending ? 'Preparing…' : 'Prepare article drafts'}</button></form>
    {(result.staged.length > 0 || result.exceptions.length > 0) && <div role="status" aria-live="polite">
      <p>{result.staged.length} drafts prepared; {result.exceptions.length} exceptions.</p>
      {result.exceptions.length > 0 && <details><summary>Inspect exceptions</summary><ul>{result.exceptions.map(x => <li key={x.id}>{x.id}: {x.reason}</li>)}</ul></details>}
    </div>}
  </section>;
}
