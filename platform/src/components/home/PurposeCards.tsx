import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/**
 * The first thing a person with no details sees on Home. Browsing stays open: nothing here is a gate, and "buy" never asks for a business.
 * With the sell intent from "List your business" one primary action is shown, with the other choices below it.
 */
export default async function PurposeCards({ locale, sell }: { locale: string; sell: boolean }) {
  const t = await getTranslations({ locale });
  const purposes = (['buy', 'sell', 'both'] as const).map((p) => ({ p, k: p === 'buy' ? 'Buy' : p === 'sell' ? 'Sell' : 'Both' }));
  return (
    <section className="acard" aria-labelledby="home-start" data-testid="purpose-cards">
      <h2 id="home-start" style={{ margin: 0 }}>{sell ? t('apphome.registerTitle') : t('apphome.startTitle')}</h2>
      {sell ? (
        <>
          <p style={{ margin: 0 }}>{t('apphome.registerBody')}</p>
          <p className="link-row" style={{ margin: 0 }}>
            <Link href="/orgs/new?purpose=sell" className="btn btn-gold">{t('apphome.registerCta')}</Link>
            <Link href="/orgs/new?purpose=buy" className="btn btn-secondary">{t('orgs.purposeBuy')}</Link>
            <Link href="/directory" className="btn btn-secondary">{t('apphome.startSkip')}</Link>
          </p>
        </>
      ) : (
        <>
          <p style={{ margin: 0 }}>{t('orgs.purposeIntro')}</p>
          <ul className="card-list" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 16rem), 1fr))', margin: 0 }}>
            {purposes.map(({ p, k }) => (
              <li key={p} className="card">
                <h3 style={{ marginTop: 0 }}><Link href={`/orgs/new?purpose=${p}`}>{t(`orgs.purpose${k}`)}</Link></h3>
                <p className="muted" style={{ margin: 0 }}>{t(`orgs.purpose${k}Hint`)}</p>
              </li>
            ))}
          </ul>
          <p className="link-row" style={{ margin: 0 }}>
            <Link href="/orgs/new?purpose=partner">{t('apphome.partnerLink')}</Link>
            <Link href="/directory">{t('apphome.startSkip')}</Link>
          </p>
        </>
      )}
      <p className="muted" style={{ margin: 0, fontSize: '0.875rem' }}>{t('apphome.startNote')}</p>
    </section>
  );
}
