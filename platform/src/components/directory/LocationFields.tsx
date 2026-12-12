'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import type { CountryOption } from '@/lib/countries';
import { MY_STATES } from '@/lib/my-states';
import CountryPicker from './CountryPicker';

/** Operating country, then the Malaysian state (in Malaysia) or a free region. `children` and `postcode` follow; the postcode rule is Malaysian. */
export default function LocationFields({ countries, country, state, region, stateLabel, stateChoose, children, postcode }: { countries: CountryOption[]; country: string; state: string | null; region: string | null; stateLabel: string; stateChoose: string; children?: ReactNode; postcode?: ReactNode }) {
  const t = useTranslations('uiDir');
  const [code, setCode] = useState(country);
  return (
    <>
      <CountryPicker id="country" name="country" label={t('operatingCountry')} options={countries} value={country} onChange={setCode} />
      {code === 'MY' ? (
        <div className="field">
          <label htmlFor="state">{stateLabel}</label>
          <select id="state" name="state" defaultValue={state ?? ''}>
            <option value="" disabled>
              {stateChoose}
            </option>
            {MY_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="region">{t('region')}</label>
          <input id="region" name="region" type="text" required maxLength={80} defaultValue={region ?? ''} />
        </div>
      )}
      {children}
      {code === 'MY' ? postcode : null}
    </>
  );
}
