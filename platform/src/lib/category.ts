import ms from '../../messages/ms.json';
import zhHans from '../../messages/zh-Hans.json';

/** Display name of a business category or category group. The database holds all three languages; older payloads without Malay use messages (by slug). */
export function catName(locale: string, c: { slug?: string; name_en: string; name_ms?: string | null; name_ta: string }): string {
  if (locale === 'ta') return c.name_ta;
  if (locale === 'ms') {
    if (c.name_ms) return c.name_ms;
    const names = ms.categories as Record<string, string>;
    return (c.slug && names[c.slug]) || c.name_en;
  }
  if (locale === 'zh-Hans') return ((zhHans.categories as Record<string, string>)[c.slug ?? ''] ?? c.name_en);
  return c.name_en;
}

/** The slug of the "Other" choice: whoever picks it says what they mean, and that text travels with the category as a custom tag. */
export const OTHER_CATEGORY = 'other';

/** The category name, with the owner's own words after "Other". */
export function catLabel(locale: string, c: { slug?: string; name_en: string; name_ms?: string | null; name_ta: string }, other?: string | null): string {
  const name = catName(locale, c);
  return c.slug === OTHER_CATEGORY && other ? `${name}: ${other}` : name;
}
