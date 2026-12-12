import { getFormatter, getTranslations } from 'next-intl/server';
import type { HalalDeclaration } from '@/server/services/directory';

/** The halal statement on a public profile: plain text, always marked as the business's own words. No logos, no tick. */
export default async function HalalDeclarationCard({ halal, locale }: { halal: HalalDeclaration; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'uiDir' });
  const fmt = await getFormatter({ locale });
  const rows: [string, string][] = [];
  if (halal.issuer) rows.push([t('halalIssuer'), halal.issuer]);
  if (halal.cert_ref) rows.push([t('halalRef'), halal.cert_ref]);
  if (halal.expiry) rows.push([t('halalExpiry'), fmt.dateTime(new Date(`${halal.expiry}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' })]);
  return (
    <section className="card halal-card" aria-labelledby="halal-h" data-testid="halal-declaration">
      <h2 id="halal-h">{t('halalTitle')}</h2>
      <strong>{t(`halalCard.${halal.status}`)}</strong>
      {rows.length > 0 ? (
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {halal.expired ? <p>{t('halalExpired')}</p> : null}
      <p className="mut">{t('halalNote')}</p>
    </section>
  );
}
