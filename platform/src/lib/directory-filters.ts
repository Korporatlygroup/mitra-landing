import { isCountry } from './countries';
import { MY_STATES } from './my-states';

/**
 * Directory filters live in the URL: ?q= &category= (repeatable) &country= (default MY, "all" for every country) &state= (Malaysia only)
 * &halal=halal|non_halal (food-related categories only) &reviewed=1 &page=. Anything malformed is dropped, never an error page.
 */
export type HalalFilter = 'halal' | 'non_halal';
export interface DirectoryFilters {
  q?: string;
  categories: string[];
  /** ISO code, or 'all'. */
  country: string;
  state?: string;
  halal?: HalalFilter;
  reviewed: boolean;
  page: number;
  /** Result layout; the grid is the default. */
  view?: 'list';
}

export const MAX_FILTER_CATEGORIES = 20;
const SLUG = /^[a-z0-9-]{2,40}$/;

export function parseDirectoryFilters(sp: Record<string, string | string[] | undefined>): DirectoryFilters {
  const list = (k: string) => (sp[k] === undefined ? [] : Array.isArray(sp[k]) ? (sp[k] as string[]) : [sp[k] as string]);
  const one = (k: string) => list(k)[0]?.trim() ?? '';
  const q = one('q').slice(0, 80);
  const rawCountry = one('country');
  const country = rawCountry.toLowerCase() === 'all' ? 'all' : isCountry(rawCountry.toUpperCase()) ? rawCountry.toUpperCase() : 'MY';
  const state = one('state');
  const halal = one('halal');
  const page = Number(one('page'));
  return {
    q: q || undefined,
    categories: [...new Set(list('category').filter((c) => SLUG.test(c)))].slice(0, MAX_FILTER_CATEGORIES),
    country,
    state: country === 'MY' && (MY_STATES as readonly string[]).includes(state) ? state : undefined,
    // Addresses shared before the filter had two sides said 'suitable' or 'certified'.
    halal: halal === 'non_halal' ? 'non_halal' : halal === 'halal' || halal === 'suitable' || halal === 'certified' ? 'halal' : undefined,
    reviewed: one('reviewed') === '1',
    page: Number.isInteger(page) && page >= 1 && page <= 80 ? page : 1,
    ...(one('view') === 'list' ? { view: 'list' as const } : {}),
  };
}

/** Query string for a set of filters. Defaults (Malaysia, page 1) are left out; a state without Malaysia is dropped. */
export function directoryQuery(f: Partial<DirectoryFilters>): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  for (const c of f.categories ?? []) sp.append('category', c);
  const country = f.country ?? 'MY';
  if (country !== 'MY') sp.set('country', country);
  if (f.state && country === 'MY') sp.set('state', f.state);
  if (f.halal) sp.set('halal', f.halal);
  if (f.reviewed) sp.set('reviewed', '1');
  if (f.view) sp.set('view', f.view);
  if (f.page && f.page > 1) sp.set('page', String(f.page));
  const s = sp.toString();
  return s ? `?${s}` : '';
}
