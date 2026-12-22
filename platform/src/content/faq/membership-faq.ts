/**
 * ONE shared FAQ source: membership-faq.json (15 approved questions, four languages, four groups). The pricing page renders it;
 * the landing site keeps a byte-identical copy in content/faq-membership.json (separate Astro repo).
 * Do not add membership restrictions or promises that the owner has not approved.
 */
import data from './membership-faq.json';

export type FaqLang = 'en' | 'ms' | 'ta' | 'zh-Hans';
export type FaqGroup = 'about' | 'membership' | 'government' | 'directory';
export const FAQ_GROUPS: FaqGroup[] = ['about', 'membership', 'government', 'directory'];
export interface FaqEntry { id: string; q: string; a: string }

const lang = (locale: string): FaqLang => (locale === 'ms' || locale === 'ta' || locale === 'zh-Hans' ? locale : 'en');

export function faqTitle(locale: string): string {
  return data.title[lang(locale)];
}

export function faqGroups(locale: string): { id: FaqGroup; title: string; items: FaqEntry[] }[] {
  const l = lang(locale);
  return FAQ_GROUPS.map((g) => ({
    id: g,
    title: data.groups[g][l],
    items: data.items.filter((i) => i.group === g).map((i) => ({ id: i.id, q: i.q[l], a: i.a[l] })),
  }));
}
