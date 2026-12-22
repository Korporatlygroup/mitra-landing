import { getTranslations } from 'next-intl/server';
import FaqAccordion from './FaqAccordion';
import { faqGroups, faqTitle } from '@/content/faq/membership-faq';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { BENEFIT_KEYS, PLAN_KEYS, type PlanKey } from '@/lib/membership/plans';
import { planHref } from '@/lib/membership/redirect';

/** The two membership cards (same benefits on both) and the FAQ. Public, no client JS: animation is CSS only and reduced-motion safe. */
export default async function MembershipPricing({ locale, signedIn }: { locale: string; signedIn: boolean }) {
  const t = await getTranslations({ locale, namespace: 'membership' });
  return (
    <div className="mem">
      <header className="mem-head">
        <h1 className="mem-h1">
          {t('heading1')} <span>{t('heading2')}</span>
        </h1>
        <p className="mem-lead">{t('lead')}</p>
      </header>
      <ul className="mem-cards" aria-label={t('plansLabel')}>
        {PLAN_KEYS.map((k: PlanKey, i) => (
          <li key={k} className={`mem-card mem-${k}`} style={{ animationDelay: `${i * 120}ms` }} data-testid={`plan-${k}`}>
            <div className="mem-top">
              <div className="mem-row">
                <h2 className="mem-name">{t(`${k}.name`)}</h2>
                <span className="mem-tag">{t(`${k}.tag`)}</span>
              </div>
              <p className="mem-price">
                <span className="mem-amt">{t(`${k}.price`)}</span> <span className="mem-per">{t(`${k}.priceNote`)}</span>
              </p>
              <p className="mem-after">{t(`${k}.after`)}</p>
              <p className="mem-blurb">{t(`${k}.blurb`)}</p>
            </div>
            <ul className="mem-list">
              {BENEFIT_KEYS.map((b) => (
                <li key={b}>
                  <Icon name="check" size={16} stroke={2.4} className="mem-tick" />
                  <span>{t(`benefits.${b}`)}</span>
                </li>
              ))}
            </ul>
            <Link href={planHref(k, signedIn, locale)} className={`mem-btn ${k === 'founding' ? 'mem-btn-primary' : 'mem-btn-outline'}`} data-testid={`plan-cta-${k}`}>
              {t(`${k}.cta`)} <span aria-hidden="true" className="mem-arrow">→</span>
            </Link>
            <p className="mem-note">{t(`${k}.note`)}</p>
          </li>
        ))}
      </ul>
      <p className="mem-foot">
        <Icon name="shield" size={16} /> {t('footnote')}
      </p>
      <section className="mem-faq" aria-labelledby="mem-faq-h">
        <h2 id="mem-faq-h">{faqTitle(locale)}</h2>
        <FaqAccordion groups={faqGroups(locale)} />
      </section>
    </div>
  );
}
