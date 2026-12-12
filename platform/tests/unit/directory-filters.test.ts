import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { categoryGroups, COMMON_CATEGORIES } from '@/lib/category-ui';
import { COUNTRY_CODES, countryName, countryOptions, isCountry } from '@/lib/countries';
import { directoryQuery, MAX_FILTER_CATEGORIES, parseDirectoryFilters } from '@/lib/directory-filters';
import { placeText } from '@/lib/place';
import { businessStep1Schema, businessStep3Schema, categoryPayload } from '@/lib/schemas';

const MIGRATION = readFileSync('supabase/migrations/20260701000247_directory_taxonomy.sql', 'utf8');

describe('directory filters in the URL', () => {
  it('defaults to Malaysia, no categories, page 1', () => {
    expect(parseDirectoryFilters({})).toEqual({ q: undefined, categories: [], country: 'MY', state: undefined, halal: undefined, reviewed: false, page: 1 });
    expect(directoryQuery(parseDirectoryFilters({}))).toBe('');
  });
  it('reads several categories, country, state, halal, reviewed and page', () => {
    const f = parseDirectoryFilters({ q: ' roti ', category: ['bakery', 'catering', 'bakery'], state: 'Selangor', halal: 'certified', reviewed: '1', page: '3' });
    expect(f).toEqual({ q: 'roti', categories: ['bakery', 'catering'], country: 'MY', state: 'Selangor', halal: 'certified', reviewed: true, page: 3 });
    expect(parseDirectoryFilters({ country: 'sg' }).country).toBe('SG');
    expect(parseDirectoryFilters({ country: 'ALL' }).country).toBe('all');
  });
  it('survives a round trip', () => {
    const f = parseDirectoryFilters({ q: 'a&b', category: ['bakery', 'grocery'], country: 'IN', halal: 'suitable', page: '2' });
    const sp = new URLSearchParams(directoryQuery(f));
    expect(parseDirectoryFilters({ q: sp.get('q')!, category: sp.getAll('category'), country: sp.get('country')!, halal: sp.get('halal')!, page: sp.get('page')! })).toEqual(f);
  });
  it('drops what is malformed instead of failing', () => {
    const f = parseDirectoryFilters({ q: 'x'.repeat(200), category: ["a'; drop", 'BAD', 'bakery'], country: 'ZZ', state: 'Atlantis', halal: 'yes', reviewed: 'true', page: '-4' });
    expect(f).toEqual({ q: 'x'.repeat(80), categories: ['bakery'], country: 'MY', state: undefined, halal: undefined, reviewed: false, page: 1 });
    for (const page of ['0', '1.5', '81', 'abc', '']) expect(parseDirectoryFilters({ page }).page).toBe(1);
    expect(parseDirectoryFilters({ category: Array.from({ length: 40 }, (_, i) => `cat-${i}`) }).categories).toHaveLength(MAX_FILTER_CATEGORIES);
  });
  it('a Malaysian state applies only to Malaysia', () => {
    expect(parseDirectoryFilters({ country: 'SG', state: 'Johor' }).state).toBeUndefined();
    expect(directoryQuery({ country: 'SG', state: 'Johor' })).toBe('?country=SG');
  });
});

describe('countries', () => {
  it('are the same 249 ISO codes the database accepts', () => {
    const fn = MIGRATION.slice(MIGRATION.indexOf('function private.valid_country'));
    const sql = fn.slice(0, fn.indexOf('$$;')).match(/\b[A-Z]{2}\b/g) ?? [];
    expect([...new Set(sql)].sort()).toEqual([...COUNTRY_CODES].sort());
    expect(COUNTRY_CODES).toHaveLength(249);
  });
  it('have a name in every language, Malaysia first', () => {
    for (const l of ['en', 'ms', 'ta']) {
      const o = countryOptions(l);
      expect(o[0].code).toBe('MY');
      expect(o.filter((c) => !c.name || c.name === c.code)).toEqual([]);
    }
    expect(countryName('en', 'SG')).toBe('Singapore');
    expect(isCountry('XX')).toBe(false);
  });
  it('places abroad show region and country, places in Malaysia show the state', () => {
    expect(placeText('en', { district: 'Klang', state: 'Selangor', country: 'MY' })).toBe('Klang, Selangor');
    expect(placeText('en', { district: null, state: null, region: 'Tamil Nadu', country: 'IN' })).toBe('Tamil Nadu, India');
  });
});

describe('categories', () => {
  it('every common category is in the migration', () => {
    expect(COMMON_CATEGORIES).toHaveLength(15);
    for (const s of COMMON_CATEGORIES) expect(MIGRATION, s).toContain(`'${s}'`);
  });
  it('are grouped in the order of the groups, with empty groups left out', () => {
    const groups = [
      { slug: 'food', name_en: 'Food', name_ms: 'Makanan', name_ta: 'உணவு', icon: 'bag' },
      { slug: 'none', name_en: 'None', name_ms: 'Tiada', name_ta: 'இல்லை', icon: 'bag' },
    ];
    const cats = [{ slug: 'bakery', name_en: 'Bakery', name_ms: 'Kedai roti', name_ta: 'பேக்கரி', group_slug: 'food', icon: 'nope', halal_applicable: true }];
    const r = categoryGroups('ms', groups, cats);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: 'Makanan', items: [{ slug: 'bakery', name: 'Kedai roti', halal: true, alt: 'bakery' }] });
  });
});

describe('business forms', () => {
  const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;
  const id = { locale: 'en', orgId: '3f0c8e0a-6f0e-4b0e-9d52-0c6a2b1f7a11' };
  it('location: Malaysia needs a state, elsewhere needs a region', () => {
    expect(businessStep3Schema.parse({ ...id, state: 'Perak' })).toMatchObject({ country: 'MY', state: 'Perak' });
    expect(msg(businessStep3Schema.safeParse({ ...id, country: 'MY', state: '' }))).toBe('invalid_state');
    expect(msg(businessStep3Schema.safeParse({ ...id, country: 'SG' }))).toBe('invalid_region');
    expect(msg(businessStep3Schema.safeParse({ ...id, country: 'ZZ', region: 'x' }))).toBe('invalid_country');
    expect(businessStep3Schema.safeParse({ ...id, country: 'IN', region: 'Tamil Nadu' }).success).toBe(true);
  });
  it('categories: main one first, two others at most, untouched when the form did not send them', () => {
    const s1 = { ...id, business_name: 'Kedai Ria', category_slug: 'bakery', registered: 'yes' };
    expect(categoryPayload(businessStep1Schema.parse({ ...s1, extra_categories: 'catering,grocery' })).category_slugs).toEqual(['bakery', 'catering', 'grocery']);
    expect(categoryPayload(businessStep1Schema.parse({ ...s1, extra_categories: '' })).category_slugs).toEqual(['bakery']);
    expect(categoryPayload(businessStep1Schema.parse(s1)).category_slugs).toBeUndefined();
    expect(msg(businessStep1Schema.safeParse({ ...s1, extra_categories: 'catering,grocery,beverages' }))).toBe('too_many_categories');
    expect(msg(businessStep1Schema.safeParse({ ...s1, halal_status: 'jakim' }))).toBe('invalid_halal');
  });
});
