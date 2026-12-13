'use client';

import { useState } from 'react';
import CountryPicker from '@/components/directory/CountryPicker';
import type { CountryOption } from '@/lib/countries';
import { MY_STATES } from '@/lib/my-states';
import { IN_STATES } from '@/lib/request-place';

/** Delivery country, then its state or region: a list for Malaysia and India, free text elsewhere. */
export default function DeliveryFields({ countries, country, state, region, labels }: {
  countries: CountryOption[];
  country: string;
  state: string | null;
  region: string | null;
  labels: { country: string; state: string; region: string; choose: string };
}) {
  const [code, setCode] = useState(country);
  const list = code === 'MY' ? MY_STATES : code === 'IN' ? IN_STATES : null;
  const name = code === 'MY' ? 'target_state' : 'target_region';
  const value = (code === country ? (code === 'MY' ? state : region) : null) ?? '';
  return (
    <>
      <CountryPicker id="target_country" name="target_country" label={labels.country} options={countries} value={country} onChange={setCode} />
      {list ? (
        <div className="field" key={code}>
          <label htmlFor={name}>{code === 'MY' ? labels.state : labels.region}</label>
          <select id={name} name={name} defaultValue={value}>
            <option value="" disabled>
              {labels.choose}
            </option>
            {list.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="field" key={code}>
          <label htmlFor={name}>{labels.region}</label>
          <input id={name} name={name} type="text" maxLength={80} defaultValue={value} />
        </div>
      )}
    </>
  );
}
