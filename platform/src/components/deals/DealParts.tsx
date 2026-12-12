import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { money } from '@/lib/deal-view';
import { formatAmount } from '@/lib/money';

export interface LineRow { description: string; quantity: string | number; unit: string; unit_price: string | number; line_total: string | number }

/** Item lines as a table on wide screens; each row stacks into labelled pairs on phones (see deals.css). */
export async function LineItemsTable({ lines, currency, caption }: { lines: LineRow[]; currency: string; caption: string }) {
  const u = await getTranslations('uiDeal');
  return (
    <table className="litems">
      <caption className="sr">{caption}</caption>
      <thead>
        <tr><th scope="col">{u('colItem')}</th><th scope="col" className="num">{u('colQty')}</th><th scope="col" className="num">{u('colUnitPrice')}</th><th scope="col" className="num">{u('colAmount')}</th></tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <th scope="row" data-label={u('colItem')}>{l.description}</th>
            <td className="num" data-label={u('colQty')}>{String(l.quantity)} {l.unit}</td>
            <td className="num" data-label={u('colUnitPrice')}>{money(currency, l.unit_price)}</td>
            <td className="num" data-label={u('colAmount')}>{money(currency, l.line_total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Subtotal, delivery fee, tax and how tax is treated, then the total, highlighted. The figures are the stored ones. */
export async function MoneySummary({ currency, subtotal, deliveryFee, taxAmount, taxTreatment, total, totalLabel }: {
  currency: string; subtotal?: string | number | null; deliveryFee?: string | number | null; taxAmount?: string | number | null; taxTreatment?: string | null; total: string | number; totalLabel: string;
}) {
  const d = await getTranslations('deals');
  return (
    <div className="msum">
      {subtotal != null ? (
        <ul className="qcard-sums">
          <li><span>{d('quoteSubtotal')}</span><span className="num">{currency} {formatAmount(subtotal)}</span></li>
          {deliveryFee != null ? <li><span>{d('quoteDeliveryFee')}</span><span className="num">{currency} {formatAmount(deliveryFee)}</span></li> : null}
          {taxAmount != null ? <li><span>{d('quoteTax')}</span><span className="num">{currency} {formatAmount(taxAmount)}</span></li> : null}
        </ul>
      ) : null}
      {taxTreatment ? <p className="mut msum-note">{d('quoteTaxTreatment')}: {taxTreatment}</p> : null}
      <p className="msum-total"><span>{totalLabel}</span><strong className="num">{money(currency, total)}</strong></p>
    </div>
  );
}

/** A titled group of label/value pairs. Rows with an empty value are left out. */
export function KeyValues({ title, rows, headingLevel = 2 }: { title?: string; rows: [string, ReactNode][]; headingLevel?: 2 | 3 }) {
  const H = `h${headingLevel}` as 'h2' | 'h3';
  const shown = rows.filter(([, v]) => v !== null && v !== undefined && v !== '');
  return (
    <section className="dkv">
      {title ? <H className="dkv-h">{title}</H> : null}
      <dl className="dkv-list">
        {shown.map(([k, v]) => (
          <div key={k} className="dkv-row"><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}
