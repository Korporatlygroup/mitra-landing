'use client';

import { useState } from 'react';

/** The type-of-work list; choosing "Other" asks what it is (the database requires it too). */
export default function CategoryWithOther({ label, choose, options, value, custom, otherLabel, otherHint }: {
  label: string;
  choose: string;
  options: { slug: string; name: string }[];
  value: string;
  custom: string;
  otherLabel: string;
  otherHint: string;
}) {
  const [slug, setSlug] = useState(value);
  return (
    <>
      <div className="field">
        <label htmlFor="category_slug">{label}</label>
        <select id="category_slug" name="category_slug" required defaultValue={value} onChange={(e) => setSlug(e.target.value)}>
          <option value="">{choose}</option>
          {options.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {slug === 'other' ? (
        <div className="field">
          <label htmlFor="category_other">{otherLabel}</label>
          <p className="hint" id="category_other-hint">
            {otherHint}
          </p>
          <input id="category_other" name="category_other" type="text" required minLength={2} maxLength={80} defaultValue={custom} aria-describedby="category_other-hint" />
        </div>
      ) : null}
    </>
  );
}
