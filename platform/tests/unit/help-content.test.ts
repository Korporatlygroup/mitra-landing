import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, GUIDES, searchGuides, searchIndex } from '@/content/help';
import { HELP_LANGS } from '@/content/help/types';
import { resolveHelpRoute } from '@/content/help/route';

const appDir = path.join(__dirname, '../../src/app/[locale]');

describe('help content', () => {
  it('has the 15 topics with unique slugs', () => {
    expect(GUIDES).toHaveLength(15);
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(15);
  });
  it('every guide has en/ms/ta text with steps, outcome and FAQs', () => {
    for (const g of GUIDES) for (const l of HELP_LANGS) {
      const t = g.text[l];
      expect(t.title, `${g.slug} ${l}`).toBeTruthy();
      expect(t.summary).toBeTruthy();
      expect(t.steps.length).toBeGreaterThan(2);
      expect(t.outcome).toBeTruthy();
      expect(t.faq.length).toBeGreaterThan(0);
    }
  });
  it('categories exist and related ids resolve', () => {
    const slugs = new Set(GUIDES.map((g) => g.slug));
    for (const g of GUIDES) {
      expect(CATEGORIES.some((c) => c.id === g.category)).toBe(true);
      for (const r of g.related) expect(slugs.has(r), `${g.slug} -> ${r}`).toBe(true);
    }
  });
  it('"Go to feature" links are real pages', () => {
    for (const g of GUIDES) {
      const rel = g.goTo.replace('{org}', '[id]').replace('{partner}', '[id]').replace(/^\//, '');
      expect(fs.existsSync(path.join(appDir, rel, 'page.tsx')) || (rel === '' && fs.existsSync(path.join(appDir, 'page.tsx'))), g.goTo).toBe(true);
    }
  });
  it('does not mention SSM, commissions or MITRA endorsement', () => {
    const all = JSON.stringify(GUIDES.map((g) => g.text.en.steps.concat(g.text.en.faq.map((f) => f.a)))).toLowerCase();
    expect(all).not.toMatch(/commission|endorse/);
  });
  it('search finds guides by words in steps and ranks titles first', () => {
    const idx = searchIndex('en');
    expect(searchGuides(idx, 'halal')[0].slug).toBe('country-halal-filters');
    expect(searchGuides(idx, 'password protected').map((e) => e.slug)).toContain('verification');
    expect(searchGuides(idx, 'zzzzqq')).toEqual([]);
    expect(searchGuides(idx, '  ')).toEqual([]);
  });
  it('resolves org routes, with a safe fallback', () => {
    expect(resolveHelpRoute('/orgs/{org}/business/360', { business: 'x' })).toBe('/orgs/x/business/360');
    expect(resolveHelpRoute('/orgs/{org}/business/360', {})).toBe('/orgs');
  });
});
