'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FIELDS, fieldKey, MAX_GROUPS, MAX_RULES, type Combine, type ConditionSet, type FieldKey, type FieldKind } from '@/lib/conditions';
import { optionLabel } from '@/lib/condition-labels';
import type { MatchRule } from '@/lib/gov-matching';

interface Row {
  key: number;
  field: FieldKey;
  op: 'gte' | 'lte';
  number: string;
  choices: string[];
  quote: string;
}
interface Group {
  key: number;
  match: Combine;
  rows: Row[];
}

let nextKey = 1;
const blank = (): Row => ({ key: nextKey++, field: 'sector', op: 'gte', number: '', choices: [], quote: '' });

function toRow(r: MatchRule): Row {
  return {
    key: nextKey++,
    field: fieldKey(r.field),
    op: r.op === 'lte' ? 'lte' : 'gte',
    number: typeof r.value === 'number' || typeof r.value === 'string' ? String(r.value) : '',
    choices: Array.isArray(r.value) ? r.value : [],
    quote: r.quote,
  };
}

function toRule(row: Row): MatchRule {
  const f: FieldKind = FIELDS[row.field];
  const quote = row.quote.trim();
  if (f.kind === 'note') return { field: 'note', op: 'note', quote };
  if (f.kind === 'choice') return { field: row.field, op: 'in', value: row.choices, quote };
  if (f.kind === 'date') return { field: row.field, op: row.op, value: row.number, quote };
  return { field: f[row.op], op: row.op, value: row.number === '' ? '' : Number(row.number), quote };
}

/**
 * Lets an editor record the conditions exactly as the provider states them, without a developer. Conditions are grouped:
 * inside a group "all" or "any" must be met, and the groups are combined the same way. The result travels in one hidden field
 * and is checked again on the server and in the database.
 */
export default function ConditionBuilder({ initial }: { initial: ConditionSet | null }) {
  const t = useTranslations('gov');
  const locale = useLocale();
  const [match, setMatch] = useState<Combine>(initial?.match ?? 'all');
  const [groups, setGroups] = useState<Group[]>(() => (initial?.groups ?? []).map((g) => ({ key: nextKey++, match: g.match, rows: g.rules.map(toRow) })));

  const value = groups.length ? JSON.stringify({ match, groups: groups.map((g) => ({ match: g.match, rules: g.rows.map(toRule) })) }) : '';
  const setGroup = (key: number, change: (g: Group) => Group) => setGroups((all) => all.map((g) => (g.key === key ? change(g) : g)));
  const setRow = (group: number, key: number, change: Partial<Row>) => setGroup(group, (g) => ({ ...g, rows: g.rows.map((r) => (r.key === key ? { ...r, ...change } : r)) }));

  const combineSelect = (id: string, label: string, current: Combine, onChange: (v: Combine) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={current} onChange={(e) => onChange(e.target.value as Combine)}>
        <option value="all">{t('cond.all')}</option>
        <option value="any">{t('cond.any')}</option>
      </select>
    </div>
  );

  return (
    <fieldset>
      <legend>{t('cond.title')}</legend>
      <p className="hint">{t('cond.hint')}</p>
      <input type="hidden" name="conditions" value={value} />
      {groups.length > 1 ? combineSelect('cond-match', t('cond.betweenGroups'), match, setMatch) : null}
      {groups.map((g, gi) => (
        <fieldset key={g.key} className="cond-group">
          <legend>{t('cond.group', { n: gi + 1 })}</legend>
          {g.rows.length > 1 ? combineSelect(`cond-g${gi}-match`, t('cond.inGroup'), g.match, (v) => setGroup(g.key, (x) => ({ ...x, match: v }))) : null}
          {g.rows.map((row, ri) => {
            const f: FieldKind = FIELDS[row.field];
            const id = `cond-g${gi}-r${ri}`;
            return (
              <div key={row.key} className="cond-row">
                <div className="field">
                  <label htmlFor={`${id}-field`}>{t('cond.fieldLabel')}</label>
                  <select id={`${id}-field`} value={row.field} onChange={(e) => setRow(g.key, row.key, { field: e.target.value as FieldKey, number: '', choices: [] })}>
                    {(Object.keys(FIELDS) as FieldKey[]).map((k) => (
                      <option key={k} value={k}>
                        {t(`cond.field.${k}`)}
                      </option>
                    ))}
                  </select>
                </div>
                {f.kind === 'number' || f.kind === 'date' ? (
                  <div className="cond-pair">
                    <div className="field">
                      <label htmlFor={`${id}-op`}>{t('cond.compare')}</label>
                      <select id={`${id}-op`} value={row.op} onChange={(e) => setRow(g.key, row.key, { op: e.target.value as 'gte' | 'lte' })}>
                        <option value="gte">{t(f.kind === 'date' ? 'cond.onOrAfter' : 'cond.atLeast')}</option>
                        <option value="lte">{t(f.kind === 'date' ? 'cond.onOrBefore' : 'cond.atMost')}</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`${id}-value`}>{t('cond.value')}</label>
                      <input id={`${id}-value`} type={f.kind === 'date' ? 'date' : 'number'} min={f.kind === 'date' ? undefined : 0} required value={row.number} onChange={(e) => setRow(g.key, row.key, { number: e.target.value })} />
                    </div>
                  </div>
                ) : null}
                {f.kind === 'choice' ? (
                  <fieldset className="cond-choices">
                    <legend>{t('cond.anyOf')}</legend>
                    <div className="check-grid">
                      {f.options.map((o) => (
                        <label key={o} className="radio">
                          <input type="checkbox" checked={row.choices.includes(o)} onChange={(e) => setRow(g.key, row.key, { choices: e.target.checked ? [...row.choices, o] : row.choices.filter((c) => c !== o) })} />
                          {optionLabel(t, locale, row.field, o)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                <div className="field">
                  <label htmlFor={`${id}-quote`}>{t('cond.quote')}</label>
                  <textarea id={`${id}-quote`} rows={2} required maxLength={600} value={row.quote} onChange={(e) => setRow(g.key, row.key, { quote: e.target.value })} />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setGroups((all) => all.map((x) => (x.key === g.key ? { ...x, rows: x.rows.filter((r) => r.key !== row.key) } : x)).filter((x) => x.rows.length))}
                >
                  {t('cond.remove')}
                </button>
              </div>
            );
          })}
          {g.rows.length < MAX_RULES ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGroup(g.key, (x) => ({ ...x, rows: [...x.rows, blank()] }))}>
              {t('cond.addCondition')}
            </button>
          ) : null}
        </fieldset>
      ))}
      {groups.length < MAX_GROUPS ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGroups((all) => [...all, { key: nextKey++, match: 'all', rows: [blank()] }])}>
          {t(groups.length ? 'cond.addGroup' : 'cond.addFirst')}
        </button>
      ) : null}
    </fieldset>
  );
}
