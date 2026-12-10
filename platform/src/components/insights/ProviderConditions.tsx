import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { assess, fieldKey, type ConditionSet } from '@/lib/conditions';
import type { AssistanceProfile } from '@/lib/gov-matching';

/** The provider's own wording, and for a signed-in business how its answers compare. Information only, never a decision. */
export default async function ProviderConditions({ locale, conditions, sectors, states, facts }: { locale: string; conditions: ConditionSet; sectors: string[]; states: string[]; facts: AssistanceProfile | null }) {
  const t = await getTranslations({ locale, namespace: 'gov' });
  const a = facts ? assess({ sectors, states, conditions }, facts) : null;
  let index = 0;
  return (
    <section className="ia-facts" aria-labelledby="cond-h">
      <h2 id="cond-h">{t('cond.providerTitle')}</h2>
      {a ? (
        <p className={`cond-outcome cond-${a.outcome}`} role="status">
          {t(`cond.outcome.${a.outcome}`)}
          {a.missing.length ? ` ${t('cond.missingList', { list: a.missing.map((f) => t(`cond.field.${f}`)).join(', ') })}` : null}
        </p>
      ) : null}
      {conditions.groups.length > 1 ? <p>{t(conditions.match === 'any' ? 'cond.anyGroup' : 'cond.allGroups')}</p> : null}
      {conditions.groups.map((g, gi) => (
        <div key={gi}>
          {g.rules.length > 1 ? <p className="muted">{t(g.match === 'any' ? 'cond.anyOfThese' : 'cond.allOfThese')}</p> : null}
          <ul>
            {g.rules.map((r, ri) => {
              const status = a?.rules[index++]?.status;
              return (
                <li key={ri}>
                  {r.quote}
                  {status ? <span className={`cond-state cond-${status}`}> ({t(`cond.state.${fieldKey(r.field) === 'note' ? 'agency' : status}`)})</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="muted">{t('cond.disclaimer')}</p>
      {a && a.outcome !== 'match' ? (
        <Link href="/business-help/find" locale={locale} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
          {t('cond.updateProfile')}
        </Link>
      ) : null}
    </section>
  );
}
