'use client';

import { useEffect, useRef, useState } from 'react';
import { money } from '@/lib/money';
import { calculateQuote } from '@/server/services/quote-calculation';

const val = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/**
 * A running estimate beside the editor. It runs the same calculation the server uses (calculateQuote) on what is typed, so the figures
 * agree; INOK still calculates again when the draft is saved and when it is sent, and only those stored figures count.
 */
export default function QuoteEstimate({ title, note, subtotalLabel, deliveryLabel, taxLabel, totalLabel, incomplete }: {
  title: string; note: string; subtotalLabel: string; deliveryLabel: string; taxLabel: string; totalLabel: string; incomplete: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [calc, setCalc] = useState<ReturnType<typeof calculateQuote> | null>(null);
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const run = () => {
      const f = new FormData(form);
      const lines = [1, 2, 3, 4, 5].flatMap((n) => (val(f, `description${n}`) ? [{ description: val(f, `description${n}`), quantity: val(f, `quantity${n}`), unit: val(f, `unit${n}`) || '-', unitPrice: val(f, `unitPrice${n}`) }] : []));
      try {
        setCalc(lines.length ? calculateQuote({ currency: 'MYR', lines, deliveryFee: val(f, 'deliveryFee') || '0', taxAmount: val(f, 'taxAmount') || '0' }) : null);
      } catch {
        setCalc(null);
      }
    };
    run();
    form.addEventListener('input', run);
    return () => form.removeEventListener('input', run);
  }, []);
  return (
    <div ref={ref} className="qe-est" aria-live="polite">
      <strong>{title}</strong>
      {calc ? (
        <ul className="qcard-sums">
          <li><span>{subtotalLabel}</span><span className="num">{money('MYR', calc.subtotal)}</span></li>
          <li><span>{deliveryLabel}</span><span className="num">{money('MYR', calc.deliveryFee)}</span></li>
          <li><span>{taxLabel}</span><span className="num">{money('MYR', calc.taxAmount)}</span></li>
          <li className="qe-est-total"><span>{totalLabel}</span><strong className="num">{money('MYR', calc.total)}</strong></li>
        </ul>
      ) : (
        <p className="mut">{incomplete}</p>
      )}
      <p className="mut qe-est-note">{note}</p>
    </div>
  );
}
