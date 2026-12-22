// Locale-aware site copy. content/site.json is the English base and the single source of every figure; content/i18n/<locale>.json holds
// translated overrides for the platform-facing sections only (deep-merged over the base). Anything not translated falls back to English.
// Programme-record sections (journey, trainer, evidence, ...) stay English on purpose: their wording is tied to verified records.
import base from '../../content/site.json';
import ms from '../../content/i18n/ms.json';
import ta from '../../content/i18n/ta.json';
import zh from '../../content/i18n/zh-Hans.json';

export const LOCALES = ['ms', 'en', 'ta', 'zh-Hans'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ms';
export const LOCALE_NAMES: Record<Locale, string> = { ms: 'Bahasa Melayu', en: 'English', ta: 'தமிழ்', 'zh-Hans': '简体中文' };
export type Site = typeof base;

type Tree = Record<string, unknown>;
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v);
const mergeAny = (a: unknown, b: unknown): unknown => {
  if (isTree(a) && isTree(b)) return merge(a, b);
  // Arrays merge by index: an override item only carries the translated text fields, the rest (paths, hrefs, icons) stays from the base.
  if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => (i < b.length ? mergeAny(x, b[i]) : x));
  return b;
};
const merge = (a: Tree, b: Tree): Tree => {
  const out: Tree = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = mergeAny(out[k], v);
  return out;
};
const overrides: Record<Locale, Tree> = { ms, en: {}, ta, 'zh-Hans': zh } as Record<Locale, Tree>;
const cache = new Map<Locale, Site>();

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
export function getSite(locale: unknown): Site {
  const l = isLocale(locale) ? locale : DEFAULT_LOCALE;
  let s = cache.get(l);
  if (!s) cache.set(l, (s = merge(base as unknown as Tree, overrides[l]) as unknown as Site));
  return s;
}
/** Path of the landing page in a language: Bahasa Melayu lives at the root, the others under /<code>/. */
export const homePath = (l: Locale) => (l === DEFAULT_LOCALE ? '/' : `/${l}/`);
