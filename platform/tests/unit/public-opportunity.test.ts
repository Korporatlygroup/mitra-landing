import { describe, expect, it } from 'vitest';
import { balance, categoryCounts, daysLeft, opportunityState, related, searchItems, snippet, programmeType, type PublicOpportunity } from '@/lib/public-opportunity';
import { safeRedirectPath } from '@/lib/safe-redirect';

const item = (type: PublicOpportunity['type'], title: string, closesOn: string | null = null): PublicOpportunity => ({
  type, title, closesOn, path: `/business-help/${title}`, provider: null, summary: null, startsOn: null, location: null, status: null,
});

describe('public opportunity previews', () => {
  it('cuts a summary at a word boundary and drops markup', () => {
    expect(snippet('<b>Hello</b>\n\n world', 50)).toBe('Hello world');
    const cut = snippet('alpha beta gamma delta epsilon zeta eta theta', 20)!;
    expect(cut.length).toBeLessThanOrEqual(20);
    expect(cut.endsWith('\u2026')).toBe(true);
    expect(snippet('   ', 20)).toBeNull();
    expect(snippet(null, 20)).toBeNull();
  });

  it('maps the published funding type', () => {
    expect([programmeType('grant'), programmeType('subsidy'), programmeType('financing'), programmeType('training'), programmeType('other'), programmeType(null)])
      .toEqual(['grant', 'grant', 'financing', 'training', 'programme', 'programme']);
  });

  it('shows one of each type before a second of any, soonest deadline first', () => {
    const list = [item('grant', 'late-grant', '2027-05-01'), item('grant', 'soon-grant', '2027-01-01'), item('tender', 't'), item('event', 'e')];
    expect(balance(list, 3).map((i) => i.title)).toEqual(['soon-grant', 'e', 't']);
    expect(balance(list, 10)).toHaveLength(4);
    expect(balance([], 6)).toEqual([]);
  });

  it('keeps a preview address as a safe return target after sign-in', () => {
    for (const next of ['/en/business-help/some-programme', '/ta/business-help/opportunities/tender/ref.1_a-2']) expect(safeRedirectPath(next, '')).toBe(next);
  });

  it('offers only categories that have records, with real counts', () => {
    const list = [item('grant', 'a'), item('grant', 'b'), item('event', 'c')];
    expect(categoryCounts(list)).toEqual([{ type: 'grant', count: 2 }, { type: 'event', count: 1 }]);
    expect(categoryCounts([])).toEqual([]);
  });

  it('searches title, provider and summary only', () => {
    const list = [{ ...item('grant', 'Solar Grant'), provider: 'Agency X' }, item('event', 'Expo')];
    expect(searchItems(list, 'solar')).toHaveLength(1);
    expect(searchItems(list, 'agency x')).toHaveLength(1);
    expect(searchItems(list, '  ')).toHaveLength(2);
  });

  it('never calls something active or open without the provider saying so', () => {
    const now = new Date('2026-12-20T00:00:00Z');
    expect(opportunityState({ type: 'grant', status: null, startsOn: null, closesOn: '2027-01-01' }, now)).toBe('unconfirmed');
    expect(opportunityState({ type: 'grant', status: 'open', startsOn: null, closesOn: null }, now)).toBe('active');
    expect(opportunityState({ type: 'grant', status: 'upcoming', startsOn: null, closesOn: null }, now)).toBe('upcoming');
    expect(opportunityState({ type: 'event', status: null, startsOn: '2027-01-05', closesOn: null }, now)).toBe('upcoming');
    expect(opportunityState({ type: 'tender', status: null, startsOn: null, closesOn: '2026-12-30T05:00:00Z' }, now)).toBe('active');
    expect(opportunityState({ type: 'news', status: null, startsOn: null, closesOn: null }, now)).toBe('published');
  });

  it('counts days in the Malaysia calendar', () => {
    const now = new Date('2026-12-20T20:00:00Z'); // 21 Dec 04:00 in Malaysia
    expect(daysLeft('2026-12-21', now)).toBe(0);
    expect(daysLeft('2026-12-25', now)).toBe(4);
    expect(daysLeft('2026-12-20', now)).toBe(-1);
    expect(daysLeft(null, now)).toBeNull();
  });

  it('relates same-type items first and never the item itself', () => {
    const a = item('grant', 'a'), b = item('event', 'b'), c = item('grant', 'c');
    expect(related(a, [a, b, c]).map((i) => i.title)).toEqual(['c', 'b']);
  });
});
