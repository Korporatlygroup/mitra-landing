import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALES, isAppLocale, resolveLocale } from '../../src/i18n/locales';
import { MESSAGES } from '../../src/i18n/messages';

describe('locale resolution', () => {
  it('defaults to Bahasa Melayu for first-time visitors', () => {
    expect(DEFAULT_LOCALE).toBe('ms');
    expect(resolveLocale({})).toBe('ms');
  });
  it('ignores Accept-Language', () => {
    expect(resolveLocale({ acceptLanguage: 'en-US,en;q=0.9' })).toBe('ms');
  });
  it('keeps a valid saved choice and rejects an invalid cookie', () => {
    for (const l of LOCALES) expect(resolveLocale({ cookie: l })).toBe(l);
    expect(resolveLocale({ cookie: 'fr' })).toBe('ms');
    expect(isAppLocale('zh')).toBe(false);
  });
  it('has a full message tree for every locale', () => {
    for (const l of LOCALES) expect(Object.keys(MESSAGES[l]).length).toBeGreaterThan(40);
  });
});
