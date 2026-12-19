import { describe, expect, it } from 'vitest';
import { balance, programmeType, snippet, type PublicOpportunity } from '@/lib/public-opportunity';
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
});
