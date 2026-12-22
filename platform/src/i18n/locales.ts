/**
 * Single source of truth for supported languages. Bahasa Melayu is the default for first-time visitors; English, Tamil and Simplified
 * Chinese are the other three. `zh-Hans` is the BCP 47 / URL code for Simplified Chinese.
 */
export const LOCALES = ['ms', 'en', 'ta', 'zh-Hans'] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = 'ms';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

/** Native display names, shown in the language menu regardless of the page language. */
export const LOCALE_NAMES: Record<AppLocale, string> = { ms: 'Bahasa Melayu', en: 'English', ta: 'தமிழ்', 'zh-Hans': '简体中文' };

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Language for a request that carries no language prefix: a valid saved choice (cookie) wins, otherwise Bahasa Melayu.
 * The browser's Accept-Language header is deliberately NOT used: the owner decision is that first-time visitors open in Malay.
 */
export function resolveLocale(input: { cookie?: string | null; acceptLanguage?: string | null }): AppLocale {
  return isAppLocale(input.cookie) ? input.cookie : DEFAULT_LOCALE;
}

/** Regex alternation of all locale codes, for path tests. */
export const LOCALE_ALT = LOCALES.join('|');
