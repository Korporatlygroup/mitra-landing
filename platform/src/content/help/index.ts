import { CATEGORIES } from './categories';
import type { CategoryId, Guide, GuideDef, GuideText, HelpLang } from './types';
import msText from './translations/ms.json';
import taText from './translations/ta.json';
import zhText from './translations/zh-Hans.json';
import { guide as a1 } from './guides/getting-started';
import { guide as a2 } from './guides/account-settings';
import { guide as a3 } from './guides/troubleshooting';
import { guide as a4 } from './guides/business-profile';
import { guide as a5 } from './guides/verification';
import { guide as a6 } from './guides/approval';
import { guide as a7 } from './guides/products-services';
import { guide as a8 } from './guides/business-directory';
import { guide as a9 } from './guides/country-halal-filters';
import { guide as a10 } from './guides/buying-selling';
import { guide as a11 } from './guides/messages-quotations';
import { guide as a12 } from './guides/international-sourcing';
import { guide as a13 } from './guides/government-assistance';
import { guide as a14 } from './guides/business-details';
import { guide as a15 } from './guides/team-members';

const DEFS: GuideDef[] = [a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15];
const tr = (all: unknown, slug: string): GuideText | undefined => (all as Record<string, GuideText | undefined>)[slug];
/** Where the source file still carries English for Malay or Tamil, the reviewed-draft translation in translations/<lang>.json replaces it; Chinese is always from its file. */
export const GUIDES: Guide[] = DEFS.map((g) => ({
  ...g,
  text: { en: g.text.en, ms: tr(msText, g.slug) ?? g.text.ms, ta: tr(taText, g.slug) ?? g.text.ta, 'zh-Hans': tr(zhText, g.slug) ?? g.text.en },
}));
export { CATEGORIES };
export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
export const guidesIn = (c: CategoryId) => GUIDES.filter((g) => g.category === c).sort((a, b) => a.order - b.order);

export interface SearchEntry { slug: string; category: CategoryId; title: string; summary: string; text: string }
export const searchIndex = (lang: HelpLang): SearchEntry[] =>
  GUIDES.map((g) => { const t = g.text[lang]; return { slug: g.slug, category: g.category, title: t.title, summary: t.summary, text: [...t.steps, ...t.faq.map((f) => `${f.q} ${f.a}`)].join(' ') }; });

/** Titles rank first; every word must match somewhere in the guide. */
export function searchGuides(entries: SearchEntry[], query: string): SearchEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = entries.map((e) => {
    const hay = `${e.title} ${e.summary} ${e.text}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return null;
    return { e, s: words.reduce((n, w) => n + (e.title.toLowerCase().includes(w) ? 3 : 0) + (e.summary.toLowerCase().includes(w) ? 1 : 0), 0) };
  }).filter((x): x is { e: SearchEntry; s: number } => x !== null);
  return scored.sort((a, b) => b.s - a.s).map((x) => x.e);
}
