import type { IconName } from '@/components/ui/Icon';
import { ICON_NAMES } from '@/components/ui/Icon';
import { catName } from './category';

export const MAX_BUSINESS_CATEGORIES = 3;

export interface CategoryRow {
  slug: string;
  name_en: string;
  name_ms?: string | null;
  name_ta: string;
  group_slug?: string;
  icon?: string;
  halal_applicable?: boolean;
  /** Published businesses (directory payload only). */
  n?: number;
}
export interface GroupRow {
  slug: string;
  name_en: string;
  name_ms: string;
  name_ta: string;
  icon: string;
}

/** One category ready to show: every category control (directory, onboarding, quick start, listing editor) works from this shape. */
export interface CategoryOption {
  slug: string;
  name: string;
  group: string;
  icon: IconName;
  halal: boolean;
  /** Lower-case English name when the shown name is in another language, so English words also find it. */
  alt?: string;
  n?: number;
}
export interface CategoryGroup {
  slug: string;
  name: string;
  items: CategoryOption[];
}

/** The common categories shown as tiles on the directory and the home page. */
export const COMMON_CATEGORIES = [
  'food-beverage', 'restaurants', 'catering', 'grocery', 'retail-shop', 'tailoring-apparel', 'beauty-wellness', 'home-services', 'renovation-construction',
  'professional-services', 'tech-digital', 'education-training', 'manufacturing', 'transport-logistics', 'events-hospitality',
];

/** The icon key comes from the database; an unknown key falls back to the neutral grid. */
export function iconOf(key: string | null | undefined): IconName {
  return key && ICON_NAMES.has(key) ? (key as IconName) : 'grid';
}

export function categoryGroups(locale: string, groups: GroupRow[], categories: CategoryRow[]): CategoryGroup[] {
  return groups
    .map((g) => ({
      slug: g.slug,
      name: catName(locale, g),
      items: categories
        .filter((c) => c.group_slug === g.slug)
        .map((c) => ({
          slug: c.slug,
          name: catName(locale, c),
          group: g.slug,
          icon: iconOf(c.icon),
          halal: Boolean(c.halal_applicable),
          alt: locale === 'en' ? undefined : c.name_en.toLowerCase(),
          n: c.n,
        })),
    }))
    .filter((g) => g.items.length > 0);
}
