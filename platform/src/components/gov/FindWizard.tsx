'use client';

import { Banknote, Cpu, GraduationCap, Globe, TrendingUp, Wallet, Wrench, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import TurnoverClass from '@/components/reg/TurnoverClass';
import { useEffect, useState } from 'react';
import { saveGovProfileAction } from '@/app/[locale]/business-help/actions';
import { FormMessage, SubmitButton, useRestoringAction } from '@/components/ActionForm';
import { CHAMBERS, HALAL, INDUSTRIES, ONLINE_PRESENCE, SELLING_PLATFORMS } from '@/lib/gov-ui';
import { INTERESTS, MARKETS } from '@/lib/gov-relevance';
import { MY_STATES } from '@/lib/schemas';
import type { GovProfile } from '@/server/services/gov';

/** The needs shown as cards. "Funding" stands for both grants and financing; the other cards are one interest each. */
const NEED_CARDS: { key: string; interests: string[]; icon: LucideIcon }[] = [
  { key: 'funding', interests: ['grants', 'financing'], icon: Banknote },
  { key: 'equipment', interests: ['equipment'], icon: Wrench },
  { key: 'working_capital', interests: ['working_capital'], icon: Wallet },
  { key: 'training', interests: ['training'], icon: GraduationCap },
  { key: 'digitalisation', interests: ['digitalisation'], icon: Cpu },
  { key: 'export', interests: ['export'], icon: Globe },
  { key: 'expansion', interests: ['expansion'], icon: TrendingUp },
];
const CARD_INTERESTS = new Set(NEED_CARDS.flatMap((c) => c.interests));
const STEPS = ['s1', 's2', 's3'] as const;

/**
 * Steps 1 to 3 of the guided finder, in one form: what is needed, a little about the business (only what is missing is asked up
 * front) and grouped requirement questions. Every question is optional. All fields stay in the form whichever step is shown, so
 * saving from any step keeps the other answers. Sensitive answers are sent by POST and never put in the address bar. Step 4, the
 * recommendations, is the list below the form.
 */
export default function FindWizard({ locale, orgId, profile, need }: { locale: string; orgId: string; profile: GovProfile | null; need: string | null }) {
  const t = useTranslations('gov');
  // Restores ticked boxes too if a save is refused.
  const [state, formAction, formRef] = useRestoringAction(saveGovProfileAction);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => setReady(true), []);
  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const v = profile ?? ({ version: 0 } as Partial<GovProfile>);

  // A visitor who came from "I need a grant" starts with that interest ticked. Profiles saved before interests existed hold only
  // "kind of help": show those ticked, so saving again does not erase them.
  const fromNeed: Record<string, string> = { grant: 'grants', financing: 'financing', training: 'training', growth: 'expansion' };
  const stored = [...(v.needs ?? []), ...(need ? [need] : [])].map((n) => fromNeed[n]).filter((n): n is string => Boolean(n));
  const [interests, setInterests] = useState<string[]>(v.interests?.length ? v.interests : [...new Set(stored)]);
  const toggle = (values: string[], on: boolean) => setInterests((cur) => (on ? [...new Set([...cur, ...values])] : cur.filter((x) => !values.includes(x))));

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
  const input = (name: string, label: string, value: string | number | null | undefined, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field">
      <label htmlFor={`gp-${name}`}>{label}</label>
      <input id={`gp-${name}`} name={name} defaultValue={value ?? ''} {...extra} />
    </div>
  );
  const num = (name: string, id: string, label: string, value: number | null | undefined, max: number, min = 0) => (
    <div className="field">
      <label htmlFor={`gp-${id}`}>{label}</label>
      <input id={`gp-${id}`} name={name} type="number" inputMode="numeric" min={min} max={max} defaultValue={value ?? ''} />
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

  // Step 2: answers INOK already holds are folded away; only the missing ones are asked.
  const business: { has: boolean; node: React.ReactNode; key: string }[] = [
    { key: 'size', has: Boolean(v.business_size), node: sel('business_size', t('f.size'), ['micro', 'small', 'medium'], v.business_size) },
    { key: 'employees', has: v.employees != null, node: num('employees', 'employees', t('f.employees'), v.employees, 100000) },
    { key: 'years', has: v.years_operating != null, node: num('years_operating', 'years', t('f.years'), v.years_operating, 200) },
    { key: 'registration', has: Boolean(v.registration), node: sel('registration', t('f.registration'), ['registered', 'licensed', 'none'], v.registration) },
    { key: 'state', has: Boolean(v.state), node: stateSelect('state', t('f.state'), v.state) },
    { key: 'established', has: v.year_established != null, node: num('year_established', 'year_established', t('biz.yearEstablished'), v.year_established, 2100, 1900) },
    { key: 'incorporated', has: Boolean(v.incorporated_on), node: input('incorporated_on', t('biz.incorporatedOn'), v.incorporated_on, { type: 'date' }) },
    { key: 'stateInc', has: Boolean(v.state_of_incorporation), node: stateSelect('state_of_incorporation', t('biz.stateInc'), v.state_of_incorporation) },
    {
      key: 'countryInc',
      has: Boolean(v.country_of_incorporation),
      node: (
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
      ),
    },
  ];
  const known = business.filter((b) => b.has);
  const unknown = business.filter((b) => !b.has);
  const others = INTERESTS.filter((i) => !CARD_INTERESTS.has(i));

  return (
    <form
      ref={formRef}
      action={formAction}
      className="form wiz"
      onInvalidCapture={(e) => {
        const panel = (e.target as HTMLElement).closest<HTMLElement>('[data-step]');
        if (panel) setStep(Number(panel.dataset.step));
      }}
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="version" value={String(v.version ?? 0)} />
      {need ? <input type="hidden" name="need" value={need} /> : null}

      <ol className="wiz-steps" aria-label={t('hub.w.steps')}>
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" aria-current={step === i ? 'step' : undefined} onClick={() => setStep(i)}>
              <span className="wiz-n">{i + 1}</span>
              {t(`hub.w.${s}`)}
            </button>
          </li>
        ))}
        <li>
          <a href="#gov-results-h">
            <span className="wiz-n">4</span>
            {t('hub.w.s4')}
          </a>
        </li>
      </ol>

      <div data-step="0" hidden={ready && step !== 0}>
        <fieldset>
          <legend>{t('biz.interests')}</legend>
          <p className="muted">{t('hub.w.needHint')}</p>
          <div className="wiz-needs">
            {NEED_CARDS.map(({ key, interests: values, icon: Icon }) => (
              <label key={key} className="wiz-need">
                <input type="checkbox" checked={values.some((x) => interests.includes(x))} onChange={(e) => toggle(values, e.target.checked)} aria-describedby={`gp-need-${key}-hint`} aria-labelledby={`gp-need-${key}`} />
                <Icon size={22} aria-hidden="true" />
                <strong id={`gp-need-${key}`}>{t(`hub.w.n.${key}`)}</strong>
                <small id={`gp-need-${key}-hint`}>{t(`hub.w.n.${key}_hint`)}</small>
              </label>
            ))}
          </div>
          {/* The card choices are posted through these, so "Funding" can send two interests. */}
          {interests.filter((i) => CARD_INTERESTS.has(i)).map((i) => (
            <input key={i} type="hidden" name="interests" value={i} />
          ))}
          <details>
            <summary className="wiz-summary">{t('hub.w.moreNeeds')}</summary>
            <div className="check-grid">
              {others.map((o) => (
                <div key={o} className="field check">
                  <input id={`gp-interests-${o}`} type="checkbox" name="interests" value={o} checked={interests.includes(o)} onChange={(e) => toggle([o], e.target.checked)} />
                  <label htmlFor={`gp-interests-${o}`}>{t(`biz.interest.${o}`)}</label>
                </div>
              ))}
            </div>
          </details>
        </fieldset>
      </div>

      <div data-step="1" hidden={ready && step !== 1}>
        <fieldset>
          <legend>{t('find.step2')}</legend>
          <p className="muted">{t('hub.w.missingOnly')}</p>
          <div className="wiz-grid">
            {unknown.map((b) => (
              <div key={b.key}>{b.node}</div>
            ))}
          </div>
          {known.length ? (
            <details>
              <summary className="wiz-summary">{t('hub.w.showKnown')}</summary>
              <p className="muted">{t('hub.w.known')}</p>
              <div className="wiz-grid">
                {known.map((b) => (
                  <div key={b.key}>{b.node}</div>
                ))}
              </div>
            </details>
          ) : null}
        </fieldset>
      </div>

      <div data-step="2" hidden={ready && step !== 2}>
        <fieldset>
          <legend>{t('hub.w.g.money')}</legend>
          <div className="wiz-grid">
            {num('funding_amount', 'funding_amount', t('biz.amount'), v.funding_amount, 100000000)}
            {num('paid_up_capital', 'paid_up_capital', t('biz.paidUp'), v.paid_up_capital, 2000000000)}
            <TurnoverClass label={t('biz.turnover')} value={v.annual_turnover} industries={v.industries?.length ? v.industries : v.sector ? [v.sector] : []} />
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('hub.w.g.markets')}</legend>
          <p>{t('biz.industries')}</p>
          {checks('industries', INDUSTRIES, v.industries?.length ? v.industries : v.sector ? [v.sector] : [], (o) => t(`biz.industry.${o}`))}
          <p>{t('biz.markets')}</p>
          {checks('target_markets', MARKETS, v.target_markets, (o) => countries.of(o) ?? o)}
          {sel('halal', t('biz.halal'), [...HALAL], v.halal, 'biz.halalStatus')}
        </fieldset>
        <details>
          <summary className="wiz-summary">{t('hub.w.g.online')}</summary>
          <fieldset>
            <legend>{t('hub.w.g.online')}</legend>
            {sel('sells_online', t('biz.sellsOnline'), ['yes', 'no'], v.sells_online === true ? 'yes' : v.sells_online === false ? 'no' : '', 'biz.yesno')}
            {input('online_platforms', t('biz.platforms'), v.online_platforms, { type: 'text', maxLength: 200 })}
            {input('memberships_note', t('biz.memberships'), v.memberships_note, { type: 'text', maxLength: 200 })}
            <p>{t('cond.field.online_presence')}</p>
            {checks('online_presence', ONLINE_PRESENCE, v.online_presence, (o) => t(`cond.opt.online_presence.${o}`))}
            <p>{t('cond.field.selling_platform')}</p>
            {checks('selling_platforms', SELLING_PLATFORMS, v.selling_platforms, (o) => t(`cond.opt.selling_platform.${o}`))}
            <p>{t('cond.field.chamber')}</p>
            {checks('chambers', CHAMBERS, v.chambers, (o) => t(`cond.opt.chamber.${o}`))}
          </fieldset>
        </details>
        <fieldset>
          <legend>{t('hub.w.g.owner')}</legend>
          <p className="muted">{t('find.sensitive')}</p>
          <div className="wiz-grid">
            {sel('community', t('f.community'), ['indian', 'bumiputera', 'other', 'prefer_not'], v.community)}
            {sel('citizenship', t('f.citizenship'), ['malaysian', 'other', 'prefer_not'], v.citizenship)}
            {num('owner_age', 'age', t('f.age'), v.owner_age, 100, 16)}
          </div>
        </fieldset>
      </div>

      <FormMessage state={state} />
      <div className="wiz-nav">
        {ready && step > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
            {t('hub.w.back')}
          </button>
        ) : null}
        {ready && step < 2 ? (
          <button type="button" className="btn btn-secondary" onClick={() => setStep(step + 1)}>
            {t('hub.w.continue')}
          </button>
        ) : null}
        <SubmitButton>{t('find.save')}</SubmitButton>
      </div>
    </form>
  );
}
