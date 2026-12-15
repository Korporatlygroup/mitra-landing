'use client';

import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { searchGuides, type SearchEntry } from '@/content/help';

/** Client-side search over the guide index passed in by the server. */
export default function HelpSearch({ entries, label, hint, none, results }: { entries: SearchEntry[]; label: string; hint: string; none: string; results: string }) {
  const [q, setQ] = useState('');
  const hits = searchGuides(entries, q);
  return (
    <div role="search" className="help-search">
      <label htmlFor="help-q"><strong>{label}</strong></label>
      <input id="help-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={hint} autoComplete="off" />
      <div aria-live="polite">
        {q.trim() ? (
          hits.length ? (
            <ul className="help-results" aria-label={results}>
              {hits.map((h) => <li key={h.slug}><Link href={`/help/${h.category}/${h.slug}`}>{h.title}</Link> <span className="mut">{h.summary}</span></li>)}
            </ul>
          ) : <p className="mut">{none}</p>
        ) : null}
      </div>
    </div>
  );
}
