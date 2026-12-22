import { getTranslations } from 'next-intl/server';

/** Plain-language meaning of the three indicative statuses, with the "not a decision" reminder. Wording of the statuses comes from the matcher's own labels. */
export default async function EligibilityStatusGuide({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'reg.elig' });
  const items = ['suitable', 'info', 'unmet'] as const;
  return (
    <details className="dtl-sec" data-testid="eligibility-guide">
      <summary className="wiz-summary">{t('title')}</summary>
      <dl style={{ margin: '8px 0' }}>
        {items.map((k) => (
          <div key={k} style={{ marginBottom: 8 }}>
            <dt>
              <strong>{t(k)}</strong>
            </dt>
            <dd style={{ margin: 0 }}>{t(`${k}Text`)}</dd>
          </div>
        ))}
      </dl>
      <p className="muted" style={{ margin: 0 }}>
        {t('disclaimer')}
      </p>
    </details>
  );
}
