import { describe, expect, it } from 'vitest';
import { fromProgramme, fromReviewed, inCategory, matchesFilters, paginate, sortOpportunities, type ReviewedRow } from '@/lib/gov-opportunities';
import type { GovProgrammeRow } from '@/server/services/gov';

const today = new Date('2026-12-18T00:00:00Z');
const programme = (over: Partial<GovProgrammeRow>) =>
  ({ id: over.name, slug: 'x', name: 'P', agency_name: 'A', funding_type: 'grant', amount_max: null, application_status: 'open', opens_on: null, closes_on: null, summary: null, is_stale: false, verification_status: 'verified', sectors: [], states: [], attrs: {}, last_verified_at: null, last_checked_at: null, ...over }) as GovProgrammeRow;
const row = (over: Partial<ReviewedRow>): ReviewedRow =>
  ({ kind: 'event', external_id: 'e1', title: 'Expo', provider: 'Org', summary: null, country: 'MY', area: 'Perak', starts_on: '2027-01-05', ends_on: '2027-01-06', closes_at: null, sectors: ['food'], venue: null, calendar_state: 'scheduled', published_on: null, ...over });

describe('government opportunities', () => {
  it('maps funding types to card kinds and keeps reviewed kinds', () => {
    expect(fromProgramme(programme({ funding_type: 'subsidy' }), today).kind).toBe('grant');
    expect(fromProgramme(programme({ funding_type: 'financing' }), today).kind).toBe('financing');
    expect(fromReviewed(row({ kind: 'tender', closes_at: '2027-01-01T04:00:00Z' }), today)).toMatchObject({ status: 'closing_soon', closesOn: '2027-01-01', href: '/business-help/opportunities/tender/e1' });
  });

  it('puts abroad and export items under international', () => {
    expect(inCategory(fromReviewed(row({ country: 'SG' }), today), 'international')).toBe(true);
    expect(inCategory(fromProgramme(programme({ attrs: { funding_purposes: ['export'] } }), today), 'international')).toBe(true);
    expect(inCategory(fromReviewed(row({}), today), 'international')).toBe(false);
  });

  it('keeps unlimited programmes visible under any sector or state, and filters the rest', () => {
    const open = fromProgramme(programme({}), today);
    const limited = fromProgramme(programme({ sectors: ['agriculture'], states: ['Johor'] }), today);
    expect(matchesFilters(open, { industry: 'food-beverage', state: 'Perak' }, today)).toBe(true);
    expect(matchesFilters(limited, { industry: 'food-beverage' }, today)).toBe(false);
    expect(matchesFilters(limited, { state: 'Perak' }, today)).toBe(false);
    expect(matchesFilters(fromReviewed(row({}), today), { industry: 'food-beverage', state: 'Perak' }, today)).toBe(true);
  });

  it('filters by words, deadline window and published funding only', () => {
    const p = fromProgramme(programme({ name: 'Equipment Grant', closes_on: '2026-12-30', amount_max: '50000' }), today);
    expect(matchesFilters(p, { q: 'grant equipment', within: 30, funding: 'upto50k' }, today)).toBe(true);
    expect(matchesFilters(p, { funding: 'over250k' }, today)).toBe(false);
    expect(matchesFilters(fromProgramme(programme({}), today), { funding: 'upto50k' }, today)).toBe(false);
  });

  it('sorts by closing date with closed items last, and paginates within range', () => {
    const items = [programme({ name: 'none' }), programme({ name: 'late', closes_on: '2027-03-01' }), programme({ name: 'gone', closes_on: '2026-01-01' }), programme({ name: 'soon', closes_on: '2026-12-20' })].map((p) => fromProgramme(p, today));
    expect(sortOpportunities(items, 'closing').map((o) => o.title)).toEqual(['soon', 'late', 'none', 'gone']);
    expect(paginate([1, 2, 3], 9, 2)).toEqual({ page: 2, pages: 2, items: [3] });
  });
});
