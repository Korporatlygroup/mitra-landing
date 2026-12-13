import { getTranslations } from 'next-intl/server';
import { money } from '@/lib/money';

/** Everything between the item lines and the total, so that the figures add up: items, delivery fee, tax and how tax is treated. */
export default async function QuoteSums({ currency, subtotal, deliveryFee, taxAmount, taxTreatment }: {
  currency: string; subtotal: string | number; deliveryFee: string | number; taxAmount: string | number; taxTreatment: string;
}) {
  const d = await getTranslations('deals');
  return (
    <>
      <ul className="qcard-sums">
        <li><span>{d('quoteSubtotal')}</span><span>{money(currency, subtotal)}</span></li>
        <li><span>{d('quoteDeliveryFee')}</span><span>{money(currency, deliveryFee)}</span></li>
        <li><span>{d('quoteTax')}</span><span>{money(currency, taxAmount)}</span></li>
      </ul>
      <p className="mut" style={{ margin: '0 0 4px' }}>{d('quoteTaxTreatment')}: {taxTreatment}</p>
    </>
  );
}
