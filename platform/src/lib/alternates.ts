import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales';
import { siteOrigin } from '@/lib/insights';

/** hreflang map for a path without the language prefix ("" for the home page, "/directory", ...). x-default is Bahasa Melayu. */
export function hreflangLanguages(path: string): Record<string, string> {
  const origin = siteOrigin();
  return { ...Object.fromEntries(LOCALES.map((l) => [l, `${origin}/${l}${path}`])), 'x-default': `${origin}/${DEFAULT_LOCALE}${path}` };
}
