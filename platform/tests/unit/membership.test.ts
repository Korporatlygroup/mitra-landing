import { describe, expect, it } from 'vitest';
import { MESSAGES } from '@/i18n/messages';
import { safeRedirectPath } from '@/lib/safe-redirect';
import { PLANS, isPlanKey } from '@/lib/membership/plans';
import { parsePlan, planHref } from '@/lib/membership/redirect';
import { startMembership } from '@/server/membership/start';

describe('membership plan links', () => {
  it('signed out founding goes to sign-up and the next path survives the existing redirect check', () => {
    const href = planHref('founding', false, 'ms');
    expect(href.startsWith('/signup?next=')).toBe(true);
    const next = decodeURIComponent(href.split('next=')[1]);
    expect(next).toBe('/ms/settings/membership?plan=founding');
    expect(safeRedirectPath(next, '')).toBe(next);
  });
  it('signed in founding goes straight to membership settings; standard registers interest', () => {
    expect(planHref('founding', true, 'en')).toBe('/settings/membership?plan=founding');
    expect(planHref('standard', false, 'en')).toBe('/express-interest?plan=standard');
  });
  it('only allow-listed plans are accepted', async () => {
    expect(parsePlan('founding')).toBe('founding');
    expect(parsePlan('//evil.com')).toBeNull();
    expect(parsePlan(['standard', 'x'])).toBe('standard');
    expect(isPlanKey('enterprise')).toBe(false);
    expect((await startMembership('x')).ok).toBe(false);
  });
  it('shows the agreed prices', () => {
    expect(PLANS.founding).toMatchObject({ priceNow: 0, annualPrice: 99 });
    expect(PLANS.standard.annualPrice).toBe(399);
  });
});

describe('membership messages', () => {
  const flat = (o: unknown, p = ''): string[] => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => flat(v, `${p}${k}.`)) : [p]);
  it('every language has every key', () => {
    const en = flat((MESSAGES.en as Record<string, unknown>).membership).sort();
    for (const l of ['ms', 'ta'] as const) expect(flat((MESSAGES[l] as Record<string, unknown>).membership).sort()).toEqual(en);
  });
  it('nav label is Harga & Keahlian in Bahasa Melayu', () => {
    expect(((MESSAGES.ms as Record<string, Record<string, string>>).membership).nav).toBe('Harga & Keahlian');
  });
});

import { faqGroups, faqTitle } from '@/content/faq/membership-faq';
describe('shared FAQ', () => {
  it('has 15 questions in four groups, all four languages filled', () => {
    for (const l of ['en', 'ms', 'ta', 'zh-Hans']) {
      const g = faqGroups(l);
      expect(g.map((x) => x.items.length)).toEqual([5, 3, 2, 5]);
      for (const i of g.flatMap((x) => x.items)) { expect(i.q.length).toBeGreaterThan(5); expect(i.a.length).toBeGreaterThan(10); }
    }
    expect(faqTitle('ms')).toBe('Soalan Lazim');
  });
});
