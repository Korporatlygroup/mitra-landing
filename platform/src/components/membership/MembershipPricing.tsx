import { Building2, ClipboardCheck, BookOpen, Landmark, MessageSquareText, Search, Target, type LucideIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { BENEFIT_KEYS, PLAN_KEYS, type PlanKey } from '@/lib/membership/plans';
import { planHref } from '@/lib/membership/redirect';
import MemMotion from './MemMotion';

const BENEFIT_ICON: Record<(typeof BENEFIT_KEYS)[number], LucideIcon> = {
  profile: Building2, discover: Search, government: Landmark, matching: Target, messaging: MessageSquareText, readiness: ClipboardCheck, resources: BookOpen,
};

/** The two membership cards (same benefits on both). Public, CSS plus one small IntersectionObserver for the reveal; reduced-motion safe. */
export default async function MembershipPricing({ locale, signedIn }: { locale: string; signedIn: boolean }) {
  const t = await getTranslations({ locale, namespace: 'membership' });
  return (
    <div className="mem wide">
      <MemMotion />
      <header className="mem-head" data-reveal>
        <h1 className="mem-h1">
          {t('heading1')} <span>{t('heading2')}</span>
        </h1>
        <p className="mem-lead">{t('lead')}</p>
      </header>
      <ul className="mem-cards" aria-label={t('plansLabel')}>
        {PLAN_KEYS.map((k: PlanKey, i) => (
          <li key={k} className={`mem-card mem-${k}`} data-reveal style={{ '--d': i * 140 } as React.CSSProperties} data-testid={`plan-${k}`}>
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
              {BENEFIT_KEYS.map((b) => {
                const Ic = BENEFIT_ICON[b];
                return (
                  <li key={b}>
                    <Ic size={18} strokeWidth={1.9} className="mem-tick" aria-hidden="true" />
                    <span>{t(`benefits.${b}`)}</span>
                  </li>
                );
              })}
            </ul>
            <Link href={planHref(k, signedIn, locale)} className={`mem-btn ${k === 'founding' ? 'mem-btn-primary' : 'mem-btn-outline'}`} data-testid={`plan-cta-${k}`}>
              {t(`${k}.cta`)} <span aria-hidden="true" className="mem-arrow">→</span>
            </Link>
            <p className="mem-note">{t(`${k}.note`)}</p>
          </li>
        ))}
      </ul>
      <p className="mem-foot">{t('footnote')}</p>
    </div>
  );
}
