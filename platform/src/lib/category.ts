import ms from '../../messages/ms.json';

/** Display name of a business category or category group. The database holds all three languages; older payloads without Malay use messages (by slug). */
export function catName(locale: string, c: { slug?: string; name_en: string; name_ms?: string | null; name_ta: string }): string {
  if (locale === 'ta') return c.name_ta;
  if (locale === 'ms') {
    if (c.name_ms) return c.name_ms;
    const names = ms.categories as Record<string, string>;
    return (c.slug && names[c.slug]) || c.name_en;
  }
  return c.name_en;
}
