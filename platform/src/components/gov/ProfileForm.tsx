'use client';

import { useTranslations } from 'next-intl';
import { saveGovProfileAction } from '@/app/[locale]/business-help/actions';
import { FormMessage, SubmitButton, useRestoringAction } from '@/components/ActionForm';
import { CHAMBERS, HALAL, INDUSTRIES, ONLINE_PRESENCE, SELLING_PLATFORMS } from '@/lib/gov-ui';
import { MY_STATES } from '@/lib/schemas';
import { INTERESTS, MARKETS } from '@/lib/gov-relevance';
import type { GovProfile } from '@/server/services/gov';

/**
 * Step 1 and 2 of the guided finder. Every question is optional ("Not sure" is a valid answer) so nobody is forced through a long
 * assessment. Community, citizenship and age are marked optional and explained: they are used only when a programme publishes
 * a rule about them and are never shown outside the organisation. The values are sent by POST, never put in the address bar.
 */
export default function ProfileForm({ locale, orgId, profile, need }: { locale: string; orgId: string; profile: GovProfile | null; need: string | null }) {
  const t = useTranslations('gov');
  // Restores ticked boxes too if a save is refused.
  const [state, formAction, formRef] = useRestoringAction(saveGovProfileAction);
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const v = profile ?? ({ version: 0 } as Partial<GovProfile>);
  const sel = (name: string, label: string, options: string[], current?: string | null, group = 'f') => (
    <div className="field">
      <label htmlFor={`gp-${name}`}>{label}</label>
      <select id={`gp-${name}`} name={name} defaultValue={current ?? ''}>
        <option value="">{t('f.unsure')}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {t(`${group}.${o}`)}
          </option>
        ))}
      </select>
    </div>
  );
  const num = (name: string, label: string, value: number | null | undefined, max: number, min = 0) => (
    <div className="field">
      <label htmlFor={`gp-${name}`}>{label}</label>
      <input id={`gp-${name}`} name={name} type="number" inputMode="numeric" min={min} max={max} defaultValue={value ?? ''} />
    </div>
  );
  const checks = (name: string, options: readonly string[], chosen: string[] | undefined, label: (o: string) => string) => (
    <div className="check-grid">
      {options.map((o) => (
        <div key={o} className="field check">
          <input id={`gp-${name}-${o}`} type="checkbox" name={name} value={o} defaultChecked={chosen?.includes(o)} />
          <label htmlFor={`gp-${name}-${o}`}>{label(o)}</label>
        </div>
      ))}
    </div>
  );
  // A state is picked from the list so it compares reliably; an older typed value is kept until changed.
  const stateSelect = (name: string, label: string, current: string | null | undefined) => {
    const known = (MY_STATES as readonly string[]).find((s) => s.toLowerCase() === (current ?? '').trim().toLowerCase());
    return (
      <div className="field">
        <label htmlFor={`gp-${name}`}>{label}</label>
        <select id={`gp-${name}`} name={name} defaultValue={known ?? current ?? ''}>
          <option value="">{t('f.unsure')}</option>
          {current && !known ? <option value={current}>{current}</option> : null}
          {MY_STATES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
    );
  };
  // A visitor who came from "I need a grant" starts with that interest ticked.
  // Profiles saved before interests existed hold only "kind of help": show those ticked, so saving again does not erase them.
  const fromNeed: Record<string, string> = { grant: 'grants', financing: 'financing', training: 'training', growth: 'expansion' };
  const stored = [...(v.needs ?? []), ...(need ? [need] : [])].map((n) => fromNeed[n]).filter((n): n is string => Boolean(n));
  const interests = v.interests?.length ? v.interests : [...new Set(stored)];
  return (
    <form ref={formRef} action={formAction} className="form">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="version" value={String(v.version ?? 0)} />
      {need ? <input type="hidden" name="need" value={need} /> : null}
      <fieldset>
        <legend>{t('biz.interests')}</legend>
        <p className="muted">{t('biz.interestsHint')}</p>
        {checks('interests', INTERESTS, interests, (o) => t(`biz.interest.${o}`))}
        {num('funding_amount', t('biz.amount'), v.funding_amount, 100000000)}
      </fieldset>
      <fieldset>
        <legend>{t('find.step2')}</legend>
        <p className="muted">{t('find.skip')}</p>
        {sel('business_size', t('f.size'), ['micro', 'small', 'medium'], v.business_size)}
        <div className="field">
          <label htmlFor="gp-employees">{t('f.employees')}</label>
          <input id="gp-employees" name="employees" type="number" inputMode="numeric" min={0} max={100000} defaultValue={v.employees ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="gp-years">{t('f.years')}</label>
          <input id="gp-years" name="years_operating" type="number" inputMode="numeric" min={0} max={200} defaultValue={v.years_operating ?? ''} />
        </div>
        {sel('registration', t('f.registration'), ['registered', 'licensed', 'none'], v.registration)}
        {stateSelect('state', t('f.state'), v.state)}
      </fieldset>
      <details>
        <summary style={{ fontWeight: 700, cursor: 'pointer', minHeight: 32 }}>{t('biz.more')}</summary>
        <fieldset>
          <legend>{t('biz.industries')}</legend>
          {checks('industries', INDUSTRIES, v.industries?.length ? v.industries : v.sector ? [v.sector] : [], (o) => t(`biz.industry.${o}`))}
        </fieldset>
        <fieldset>
          <legend>{t('biz.markets')}</legend>
          {checks('target_markets', MARKETS, v.target_markets, (o) => countries.of(o) ?? o)}
        </fieldset>
        {num('year_established', t('biz.yearEstablished'), v.year_established, 2100, 1900)}
        <div className="field">
          <label htmlFor="gp-incorporated_on">{t('biz.incorporatedOn')}</label>
          <input id="gp-incorporated_on" name="incorporated_on" type="date" defaultValue={v.incorporated_on ?? ''} />
        </div>
        {stateSelect('state_of_incorporation', t('biz.stateInc'), v.state_of_incorporation)}
        <div className="field">
          <label htmlFor="gp-country_of_incorporation">{t('biz.countryInc')}</label>
          <select id="gp-country_of_incorporation" name="country_of_incorporation" defaultValue={v.country_of_incorporation ?? ''}>
            <option value="">{t('f.unsure')}</option>
            {MARKETS.map((o) => (
              <option key={o} value={o}>
                {countries.of(o) ?? o}
              </option>
            ))}
          </select>
        </div>
        {sel('sells_online', t('biz.sellsOnline'), ['yes', 'no'], v.sells_online === true ? 'yes' : v.sells_online === false ? 'no' : '', 'biz.yesno')}
        <div className="field">
          <label htmlFor="gp-platforms">{t('biz.platforms')}</label>
          <input id="gp-platforms" name="online_platforms" type="text" maxLength={200} defaultValue={v.online_platforms ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="gp-memberships">{t('biz.memberships')}</label>
          <input id="gp-memberships" name="memberships_note" type="text" maxLength={200} defaultValue={v.memberships_note ?? ''} />
        </div>
        <fieldset>
          <legend>{t('cond.field.online_presence')}</legend>
          {checks('online_presence', ONLINE_PRESENCE, v.online_presence, (o) => t(`cond.opt.online_presence.${o}`))}
        </fieldset>
        <fieldset>
          <legend>{t('cond.field.selling_platform')}</legend>
          {checks('selling_platforms', SELLING_PLATFORMS, v.selling_platforms, (o) => t(`cond.opt.selling_platform.${o}`))}
        </fieldset>
        <fieldset>
          <legend>{t('cond.field.chamber')}</legend>
          {checks('chambers', CHAMBERS, v.chambers, (o) => t(`cond.opt.chamber.${o}`))}
        </fieldset>
        {sel('halal', t('biz.halal'), [...HALAL], v.halal, 'biz.halalStatus')}
        {num('paid_up_capital', t('biz.paidUp'), v.paid_up_capital, 2000000000)}
        {num('annual_turnover', t('biz.turnover'), v.annual_turnover, 2000000000)}
      </details>
      <fieldset>
        <legend>{t('f.community')}</legend>
        <p className="muted">{t('find.sensitive')}</p>
        {sel('community', t('f.community'), ['indian', 'bumiputera', 'other', 'prefer_not'], v.community)}
        {sel('citizenship', t('f.citizenship'), ['malaysian', 'other', 'prefer_not'], v.citizenship)}
        <div className="field">
          <label htmlFor="gp-age">{t('f.age')}</label>
          <input id="gp-age" name="owner_age" type="number" inputMode="numeric" min={16} max={100} defaultValue={v.owner_age ?? ''} />
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton>{t('find.save')}</SubmitButton>
    </form>
  );
}
