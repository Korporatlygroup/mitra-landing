'use client';

import { useState, type ReactNode } from 'react';

/**
 * The item rows of the quotation editor. All rows are real form fields (so the server reads them as before); the rows past the
 * first few filled ones are hidden until "Add item" is used, so a short quotation is not a wall of empty boxes.
 */
export default function QuoteLines({ rows, initial, addLabel, limitNote }: { rows: ReactNode[]; initial: number; addLabel: string; limitNote: string }) {
  const [shown, setShown] = useState(Math.min(Math.max(initial, 1), rows.length));
  return (
    <>
      {rows.map((r, i) => (
        <div key={i} className="qe-row" hidden={i >= shown}>
          {r}
        </div>
      ))}
      {shown < rows.length ? (
        <button type="button" className="btn btn-secondary btn-sm qe-add" onClick={() => setShown(shown + 1)}>
          + {addLabel}
        </button>
      ) : (
        <p className="mut qe-limit">{limitNote}</p>
      )}
    </>
  );
}
