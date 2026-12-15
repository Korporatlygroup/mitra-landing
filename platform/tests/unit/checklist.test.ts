import { describe, expect, it } from 'vitest';
import { businessChecklist, type ChecklistFacts } from '@/lib/guides/checklist';
import { afterCreatePath, afterSignInPath } from '@/lib/guides/next-step';

const base = '/orgs/o/business';
const owner = new Set(['business:edit', 'listing:publish', 'verification:submit', 'assist:manage', 'request:respond', 'member:invite']);
const fresh: ChecklistFacts = { profile: null, listing: null, products: [], representativeName: null, claims: [], assistanceVersion: 0, customerContacts: 0, activeMembers: 1, pendingInvitations: 0 };
const profile = { registration_status: 'unregistered', ssm_number: null, state: 'Selangor', region: null };
const draft = { headline: 'Fresh lunch boxes daily', description: 'We cook fresh lunch boxes and cater for small events.', services: [{}] };
const list = (f: Partial<ChecklistFacts>, perms = owner) => businessChecklist({ ...fresh, ...f }, perms, base, 'o')!;
const st = (c: ReturnType<typeof list>, k: string) => [...c.required, ...c.optional].find((i) => i.key === k)?.status;

describe('Getting Started checklist', () => {
  it('a new business: only naming is done, the quick start is the way in', () => {
    const c = list({});
    expect(c.required.map((i) => i.key)).toEqual(['name', 'basics', 'page', 'publish']);
    expect(c.done).toBe(1);
    expect(c.complete).toBe(false);
    expect(c.required[1]!.href).toBe(`${base}/quickstart`);
  });

  it('every required step can be completed from stored records', () => {
    const c = list({ profile, listing: { live_status: 'published', review_status: 'approved', live_version: 1, draft } });
    expect(c.done).toBe(4);
    expect(c.complete).toBe(true);
  });

  it('a page waiting for review is not done, and a requested change reopens the list', () => {
    const waiting = list({ profile, listing: { live_status: 'unpublished', review_status: 'pending_review', live_version: 0, draft } });
    expect(st(waiting, 'publish')).toBe('pending_review');
    expect(waiting.complete).toBe(false);
    const changes = list({ profile, listing: { live_status: 'published', review_status: 'changes_requested', live_version: 1, draft } });
    expect(st(changes, 'publish')).toBe('changes_required');
    expect(changes.needsChanges).toBe(true);
    expect(st(list({ profile, listing: { live_status: 'suspended', review_status: 'approved', live_version: 1, draft } }), 'publish')).toBe('changes_required');
  });

  it('a published page with a newer edit waiting stays done, with a note', () => {
    const c = list({ profile, listing: { live_status: 'published', review_status: 'pending_review', live_version: 1, draft } });
    expect(c.required[3]).toMatchObject({ status: 'completed', note: 'updateWaiting' });
  });

  it('progress counts required steps only; optional steps never block', () => {
    const c = list({ profile, listing: { live_status: 'published', review_status: 'approved', live_version: 1, draft } });
    expect(c.optional.some((i) => i.status !== 'completed')).toBe(true);
    expect(c.complete).toBe(true);
  });

  it('customer requests are locked until the page is published', () => {
    expect(list({ profile }).optional.find((i) => i.key === 'opportunities')).toMatchObject({ status: 'locked', href: null });
    expect(st(list({ profile, customerContacts: 2 }), 'opportunities')).toBe('completed');
  });

  it('verification is optional and follows the claim statuses', () => {
    expect(st(list({ claims: ['submitted'] }), 'verification')).toBe('pending_review');
    expect(st(list({ claims: ['approved', 'needs_info'] }), 'verification')).toBe('changes_required');
    expect(st(list({ claims: ['approved'] }), 'verification')).toBe('completed');
    expect(list({}).required.some((i) => i.key === ('verification' as string))).toBe(false);
  });

  it('products, registration number, team follow their records', () => {
    expect(st(list({ products: ['draft'] }), 'product')).toBe('in_progress');
    expect(st(list({ products: ['in_review', 'draft'] }), 'product')).toBe('pending_review');
    expect(st(list({ products: ['live'] }), 'product')).toBe('completed');
    expect(st(list({ profile: { ...profile, registration_status: 'registered' } }), 'registration')).toBe('not_started');
    expect(st(list({ profile }), 'registration')).toBeUndefined();
    expect(st(list({ pendingInvitations: 1 }), 'team')).toBe('in_progress');
    expect(st(list({ activeMembers: 2 }), 'team')).toBe('completed');
  });

  it('respects permissions: staff cannot publish, viewers get no checklist', () => {
    const staff = new Set(['business:edit']);
    const c = list({ profile }, staff);
    expect(c.required[3]).toMatchObject({ href: null, note: 'askOwner' });
    expect(c.optional.map((i) => i.key)).toEqual(['product', 'representative']);
    expect(businessChecklist(fresh, new Set(['business:read']), base, 'o')).toBeNull();
  });
});

describe('next step after sign-up', () => {
  it('routes by what was created; a buyer goes Home and is never sent to business set-up', () => {
    expect(afterCreatePath('business', 'en', 'x')).toBe('/en/orgs/x/business/quickstart');
    expect(afterCreatePath('partner', 'ms', 'x')).toBe('/ms/orgs/x/partner');
    expect(afterCreatePath('buyer', 'ta', 'x')).toBe('/ta');
  });
  it('sign-in only follows the sell intent when there are no details at all', () => {
    expect(afterSignInPath('sell', 0, 'en')).toBe('/en/orgs/new?purpose=sell');
    expect(afterSignInPath('sell', 1, 'en')).toBe('/en');
    expect(afterSignInPath(undefined, 0, 'en')).toBe('/en');
  });
});
