'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { classifyByTurnover, SME_MICRO_MAX, SME_THRESHOLDS, smeSectorOf, type SmeSector } from '@/lib/sme-class';

const SME_URL = 'https://smecorp.gov.my/index.php/en/policies/2020-02-11-08-01-24/sme-definition';
const rm = (n: number) => n.toLocaleString('en-MY');

/** Yearly sales input (posted as `annual_turnover`, unchanged) with a live, clearly labelled turnover-based SME classification. Display only. */
export default function TurnoverClass({ label, value, industries }: { label: string; value: number | null | undefined; industries?: readonly string[] | null }) {
  const t = useTranslations('reg.sme');
  const [text, setText] = useState(value == null ? '' : String(value));
  const [sector, setSector] = useState<SmeSector>(smeSectorOf(industries));
  const n = text.trim() === '' ? null : Number(text);
  const cls = classifyByTurnover(n, sector);
  const th = SME_THRESHOLDS[sector];
  return (
    <div className="field" data-testid="turnover-class">
      <label htmlFor="gp-annual_turnover">{label}</label>
      <input id="gp-annual_turnover" name="annual_turnover" type="number" inputMode="numeric" min={0} max={2000000000} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="gp-turnover-result" />
      <fieldset style={{ border: 0, padding: 0, margin: '8px 0 0' }}>
        <legend className="muted">{t('sector')}</legend>
        {(['services', 'manufacturing'] as const).map((s) => (
          <label key={s} style={{ marginRight: 16 }}>
            <input type="radio" value={s} checked={sector === s} onChange={() => setSector(s)} /> {t(s)}
          </label>
        ))}
      </fieldset>
      <div id="gp-turnover-result" role="status" aria-live="polite">
        <p style={{ margin: '8px 0 0' }}>
          <strong>{t('title')}: </strong>
          <span data-testid="turnover-result" data-class={cls ?? 'none'}>{cls ? t(cls) : t('empty')}</span>
        </p>
        {cls === 'above' ? <p className="muted" style={{ margin: '4px 0 0' }}>{t('aboveText', { ceiling: rm(th.mediumMax) })}</p> : null}
      </div>
      <p className="hint">{t('ranges', { micro: rm(SME_MICRO_MAX), small: rm(th.smallMax), medium: rm(th.mediumMax) })}</p>
      <p className="hint">
        {t('matching')} {t('note')}{' '}
        <a href={SME_URL} target="_blank" rel="noopener noreferrer">
          {t('source')}
        </a>
      </p>
    </div>
  );
}
