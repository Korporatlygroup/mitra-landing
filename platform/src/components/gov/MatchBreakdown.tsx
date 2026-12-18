import { getTranslations } from 'next-intl/server';
import StatusIndicator from '@/components/shared/StatusIndicator';
import { Link } from '@/i18n/navigation';
import type { MatchResult, RuleStatus } from '@/lib/gov-matching';
import { matchStatus } from '@/lib/gov-opportunities';
import { textLang } from '@/lib/gov-ui';

const GROUPS: [RuleStatus, string][] = [['met', 'met'], ['agency', 'confirm'], ['unknown', 'missing'], ['not_met', 'unmet']];

/** On a recommendation: where it stands, then which published requirements are met, to confirm, missing or not met, and what to do next. */
export default async function MatchBreakdown({ match, locale, href, name }: { match: MatchResult; locale: string; href: string; name: string }) {
  const t = await getTranslations({ locale, namespace: 'gov' });
  const status = matchStatus(match.label);
  return (
    <>
      {status ? <StatusIndicator label={t(`hub.w.s.${status}`)} tone={status === 'suitable' ? 'success' : status === 'unmet' ? 'danger' : 'warning'} /> : null}
      <details className="mreq">
        <summary>
          {t('hub.d.eligibility')} · {t('hub.w.nextSteps')}
          <span className="sr">: {name}</span>
        </summary>
        {GROUPS.map(([s, key]) => {
          const rules = match.rules.filter((r) => r.status === s);
          return rules.length ? (
            <div key={s}>
              <h3>{t(`hub.w.${key}`)}</h3>
              <ul>
                {rules.map((r, i) => (
                  <li key={`${r.field}-${i}`} lang={textLang(r.quote)}>
                    {r.quote}
                  </li>
                ))}
              </ul>
            </div>
          ) : null;
        })}
        <h3>{t('hub.w.nextSteps')}</h3>
        <ul>
          <li>
            <Link href={href} locale={locale}>
              {t('hub.w.stepRead')}
            </Link>
          </li>
          {match.missing.length ? (
            <li>
              <a href="#gov-profile-h">{t('hub.w.stepAdd')}</a>: {[...new Set(match.missing.map((m) => t(`match.field.${m}`)))].join(', ')}
            </li>
          ) : null}
        </ul>
      </details>
    </>
  );
}
