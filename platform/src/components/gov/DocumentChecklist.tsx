'use client';

import { Check, FileText } from 'lucide-react';
import { useLocalList } from '@/lib/local-store';

const isText = (x: unknown): x is string => typeof x === 'string';

/**
 * Required documents as a checklist the member can tick while preparing. Ticks live only in this browser (localStorage), keyed by programme:
 * nothing is sent to the agency, to INOK, or stored in the database. The list itself is exactly what the provider published.
 */
export default function DocumentChecklist({ id, items, labels }: { id: string; items: Array<{ text: string; lang?: string }>; labels: { progress: string; hint: string } }) {
  const [done, setDone] = useLocalList(`inok:docs:${id}`, isText);
  const toggle = (text: string) => setDone(done.includes(text) ? done.filter((x) => x !== text) : [...done, text]);
  const count = items.filter((i) => done.includes(i.text)).length;
  const pct = items.length ? Math.round((count / items.length) * 100) : 0;
  return (
    <div className="gdt-doclist">
      <p className="gdt-doc-hint">{labels.hint}</p>
      <div className="gdt-progress" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={count} aria-label={labels.progress.replace('{done}', String(count)).replace('{total}', String(items.length))}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="gdt-doc-count" aria-live="polite">{labels.progress.replace('{done}', String(count)).replace('{total}', String(items.length))}</p>
      <ul className="gdt-doc-items">
        {items.map((it) => {
          const on = done.includes(it.text);
          return (
            <li key={it.text} className={on ? 'is-done' : undefined}>
              <label>
                <input type="checkbox" checked={on} onChange={() => toggle(it.text)} />
                <span className="gdt-tick" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                <FileText size={16} aria-hidden="true" className="gdt-doc-ico" />
                <span lang={it.lang}>{it.text}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
