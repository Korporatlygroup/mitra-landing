import { defineRouting } from 'next-intl/routing';
import { DEFAULT_LOCALE, LOCALES } from './locales';

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
  // The language is decided by the URL, then by our own saved-choice check in the proxy (see resolveLocale): the browser's
  // Accept-Language header must not override the Bahasa Melayu default for first-time visitors.
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];
