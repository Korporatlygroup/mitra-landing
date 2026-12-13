import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catLabel } from '@/lib/category';
import { directoryQuery, parseDirectoryFilters } from '@/lib/directory-filters';
import { halalChips } from '@/lib/halal';
import { businessStep1Schema, categoryPayload, productDraftData, productUpdateSchema } from '@/lib/schemas';

const MIGRATION = readFileSync('supabase/migrations/20260701000250_directory_halal_other.sql', 'utf8');
const msg = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;
const id = '3f0c8e0a-6f0e-4b0e-9d52-0c6a2b1f7a11';

describe('halal filter in the address', () => {
  it('has a halal and a non-halal side; older addresses still mean halal', () => {
    expect(parseDirectoryFilters({ halal: 'halal' }).halal).toBe('halal');
    expect(parseDirectoryFilters({ halal: 'non_halal' }).halal).toBe('non_halal');
    expect(parseDirectoryFilters({ halal: 'suitable' }).halal).toBe('halal');
    expect(parseDirectoryFilters({ halal: 'certified' }).halal).toBe('halal');
    expect(parseDirectoryFilters({ halal: 'unspecified' }).halal).toBeUndefined();
    expect(directoryQuery({ halal: 'non_halal' })).toBe('?halal=non_halal');
  });
});

describe('halal labels on a card', () => {
  const food = [{ halal_applicable: true }];
  const declared = (status: string, expired = false) => ({ status, expired });
  it('never treats "nothing said" as non-halal', () => {
    expect(halalChips({ categories: food, halal: null })).toEqual(['unspecified']);
    expect(halalChips({ categories: [{ halal_applicable: false }], halal: null })).toEqual([]);
  });
  it('shows the declaration, and what products say when it differs', () => {
    expect(halalChips({ categories: food, halal: declared('certified_declared') })).toEqual(['halal']);
    expect(halalChips({ categories: food, halal: declared('not_halal') })).toEqual(['non_halal']);
    expect(halalChips({ categories: food, halal: declared('self_declared_suitable'), product_halal: true, product_non_halal: true })).toEqual(['halal', 'some_non_halal']);
    expect(halalChips({ categories: food, halal: null, product_halal: true })).toEqual(['some_halal']);
  });
  it('shows nothing for a declaration whose date has passed', () => {
    expect(halalChips({ categories: food, halal: declared('certified_declared', true) })).toEqual([]);
  });
});

describe('"Other, please specify"', () => {
  const s1 = { locale: 'en', orgId: id, business_name: 'Kedai Ria', registered: 'yes' };
  it('is required when the main or an extra category is Other', () => {
    expect(msg(businessStep1Schema.safeParse({ ...s1, category_slug: 'other' }))).toBe('category_other_required');
    expect(msg(businessStep1Schema.safeParse({ ...s1, category_slug: 'bakery', extra_categories: 'other', category_other: ' x ' }))).toBe('category_other_required');
    const ok = businessStep1Schema.parse({ ...s1, category_slug: 'other', category_other: ' Kite making ' });
    expect(categoryPayload(ok).category_other).toBe('Kite making');
    expect(businessStep1Schema.safeParse({ ...s1, category_slug: 'bakery' }).success).toBe(true);
  });
  it('travels with a partner product draft', () => {
    const d = productUpdateSchema.parse({ locale: 'en', orgId: id, supplierId: id, productId: id, expectedVersion: '1', category_slug: 'other', category_other: 'Brass lamps' });
    expect(productDraftData(d)).toMatchObject({ category_slug: 'other', category_other: 'Brass lamps' });
  });
  it('is shown after the category name, only for Other', () => {
    const other = { slug: 'other', name_en: 'Other', name_ms: 'Lain-lain', name_ta: 'மற்றவை' };
    expect(catLabel('en', other, 'Kite making')).toBe('Other: Kite making');
    expect(catLabel('ms', other, null)).toBe('Lain-lain');
    expect(catLabel('en', { ...other, slug: 'bakery', name_en: 'Bakery' }, 'Kite making')).toBe('Bakery');
  });
});

describe('migration 250', () => {
  it('neither reads the private assistance answer nor publishes anything', () => {
    const sql = MIGRATION.replace(/^\s*--.*$/gm, '');
    expect(sql).not.toContain('gov_assistance_profiles');
    expect(sql).not.toMatch(/update public\.business_listings[\s\S]{0,80}live_halal_status/);
    expect(sql).not.toMatch(/insert into public\.business_categories/);
  });
});
