import { describe, expect, it } from 'vitest';
import {
  completeness,
  invitationState,
  isEstablished,
  listingPublication,
  matchesFilter,
  nextStepIndex,
  parseFilter,
  productPublication,
  setupPath,
  showMedianReply,
  type OwnerFacts,
} from '@/lib/business-ui';

const fresh: OwnerFacts = {
  hasProfile: false,
  registrationDone: false,
  hasLocation: false,
  hasRepresentative: false,
  listingWritten: false,
  listingPublished: false,
  offers: 0,
  assistanceAnswered: false,
  requestsSeen: 0,
  enquiriesReceived: 0,
  quotesSent: 0,
  orders: 0,
};
const base = '/orgs/o/business';

describe('owner home: setup path or dashboard', () => {
  it('a business with nothing public and no customer is new; any real activity makes it established', () => {
    expect(isEstablished(fresh)).toBe(false);
    expect(isEstablished({ ...fresh, listingPublished: true })).toBe(true);
    expect(isEstablished({ ...fresh, enquiriesReceived: 1 })).toBe(true);
    expect(isEstablished({ ...fresh, quotesSent: 1 })).toBe(true);
    expect(isEstablished({ ...fresh, orders: 1 })).toBe(true);
  });

  it('keeps the agreed order and starts with the quick start', () => {
    const steps = setupPath(fresh, base);
    expect(steps.map((s) => s.key)).toEqual(['business', 'listing', 'offers', 'customers', 'assistance', 'opportunities']);
    expect(steps[0]!.href).toBe(`${base}/quickstart`);
    expect(nextStepIndex(steps)).toBe(0);
  });

  it('sends a half-finished business to the first missing part, then moves on', () => {
    const half = { ...fresh, hasProfile: true, registrationDone: true };
    expect(setupPath(half, base)[0]).toMatchObject({ done: false, href: `${base}/onboarding?step=3` });
    const full = { ...half, hasLocation: true, hasRepresentative: true };
    expect(nextStepIndex(setupPath(full, base))).toBe(1);
  });

  it('hides the median reply time until enough enquiries were answered', () => {
    expect(showMedianReply(null)).toBe(false);
    expect(showMedianReply({ enquiries_answered: 4, median_response_minutes: 10 })).toBe(false);
    expect(showMedianReply({ enquiries_answered: 5, median_response_minutes: null })).toBe(false);
    expect(showMedianReply({ enquiries_answered: 5, median_response_minutes: 10 })).toBe(true);
  });
});

describe('completeness', () => {
  it('counts only the checks met', () => {
    expect(completeness([{ ok: true }, { ok: false }, { ok: true }])).toEqual({ done: 2, total: 3, pct: 67 });
    expect(completeness([])).toEqual({ done: 0, total: 0, pct: 0 });
  });
});

describe('publication status', () => {
  it('shows what waits for someone before what is public, and a suspension before everything', () => {
    expect(listingPublication('published', 'approved', 1)).toBe('published');
    expect(listingPublication('published', 'editing', 1)).toBe('published');
    expect(listingPublication('published', 'pending_review', 1)).toBe('in_review');
    expect(listingPublication('published', 'changes_requested', 1)).toBe('changes');
    expect(listingPublication('suspended', 'pending_review', 1)).toBe('suspended');
    expect(listingPublication('unpublished', 'approved', 2)).toBe('unpublished');
    expect(listingPublication('unpublished', 'editing', 0)).toBe('draft');
    expect(listingPublication(null, null, null)).toBe('draft');
  });

  it('never calls an unknown product status public', () => {
    expect(productPublication('live')).toBe('published');
    expect(productPublication('something_new')).toBe('draft');
  });

  it('filters group what needs the owner, and ignore unknown query values', () => {
    expect(matchesFilter('rejected', 'changes')).toBe(true);
    expect(matchesFilter('suspended', 'unpublished')).toBe(true);
    expect(matchesFilter('draft', 'published')).toBe(false);
    expect(matchesFilter('draft', 'all')).toBe(true);
    expect(parseFilter('draft')).toBe('draft');
    expect(parseFilter(['x'])).toBe('all');
    expect(parseFilter(undefined)).toBe('all');
  });
});

describe('invitationState', () => {
  it('compares the expiry with now', () => {
    const now = new Date('2026-12-11T00:00:00Z');
    expect(invitationState('2026-12-12T00:00:00Z', now)).toBe('pending');
    expect(invitationState('2026-12-10T00:00:00Z', now)).toBe('expired');
  });
});
