import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RAW_MESSAGES } from '../../src/i18n/messages';

type Tree = Record<string, unknown>;
const leaves = (o: unknown, p = ''): [string, string][] =>
  o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o as Tree).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : Array.isArray(o) ? o.flatMap((v, i) => leaves(v, `${p}.${i}`)) : [[p, String(o)]];

const en = new Map(leaves(RAW_MESSAGES.en));
// A string that is identical to English is allowed only when it is a name, code or unit (checked for ms/ta/zh by the existing messages test); here we only require the key to exist.
describe('every language has every key that English has', () => {
  for (const locale of ['ms', 'ta', 'zh-Hans'] as const) {
    it(locale, () => {
      const have = new Set(leaves(RAW_MESSAGES[locale]).map(([k]) => k));
      const missing = [...en.keys()].filter((k) => !have.has(k));
      if (process.env.DUMP_GAPS) writeFileSync(`${process.env.DUMP_GAPS}/${locale}.json`, JSON.stringify(Object.fromEntries(missing.map((k) => [k, en.get(k)])), null, 1));
      expect(missing.slice(0, 40), `${missing.length} keys missing in ${locale} (first 40)`).toEqual([]);
    });
  }
});
