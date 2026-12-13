import { describe, expect, it } from 'vitest';
import { mytDay, orderActions, orderTimeline, quoteActions, quoteRef, unreadByConversation, versionState, type OrderStatus } from '@/lib/deal-view';
import { money } from '@/lib/money';

const now = new Date('2026-12-12T00:00:00Z');
const v1 = { id: 'v1', version_number: 1, valid_until: '2026-12-20T15:59:59Z' };
const v2 = { id: 'v2', version_number: 2, valid_until: '2026-12-20T15:59:59Z' };
const quote = (status: string, current: string, accepted: string | null = null) => ({ id: 'q', status, current_version_id: current, accepted_version_id: accepted });

describe('quotation version state', () => {
  it('a replaced version says which version replaced it and is never called withdrawn', () => {
    expect(versionState(quote('sent', 'v2'), v1, [v1, v2], now)).toEqual({ key: 'superseded', current: false, accepted: false, supersededBy: 2 });
    expect(versionState(quote('accepted', 'v2', 'v2'), v1, [v1, v2], now).key).toBe('superseded');
  });
  it('only the version recorded as accepted is marked accepted', () => {
    expect(versionState(quote('accepted', 'v2', 'v2'), v2, [v1, v2], now)).toMatchObject({ key: 'accepted', accepted: true });
    expect(versionState(quote('accepted', 'v2', 'v2'), v1, [v1, v2], now).accepted).toBe(false);
  });
  it('a sent version past its validity has expired', () => {
    expect(versionState(quote('sent', 'v1'), v1, [v1], new Date('2026-12-21T00:00:00Z')).key).toBe('expired');
  });
});

describe('actions offered on a quotation', () => {
  const st = (status: string, v = v1, all = [v1]) => versionState(quote(status, all[all.length - 1]!.id), v, all, now);
  it('the buyer can answer only the current, sent version', () => {
    expect(quoteActions('buyer', st('sent'), false)).toEqual(['accept', 'request_revision', 'decline']);
    expect(quoteActions('buyer', st('sent', v1, [v1, v2]), false)).toEqual([]);
    for (const s of ['withdrawn', 'declined', 'accepted', 'revision_requested']) expect(quoteActions('buyer', st(s), true), s).toEqual([]);
  });
  it('the seller can withdraw a sent version and revise when the database allows a draft', () => {
    expect(quoteActions('seller', st('sent'), false)).toEqual(['withdraw']);
    expect(quoteActions('seller', st('revision_requested'), true)).toEqual(['revise']);
    expect(quoteActions('seller', st('accepted'), false)).toEqual([]);
  });
});

describe('agreement', () => {
  it('offers the transitions of order_action and nothing else', () => {
    const list = (side: 'buyer' | 'seller', s: OrderStatus) => orderActions(side, s).map((a) => a.action);
    expect(list('seller', 'agreed')).toEqual(['start', 'cancel']);
    expect(list('buyer', 'agreed')).toEqual(['cancel']);
    expect(list('seller', 'in_progress')).toEqual(['mark_delivered']);
    expect(list('buyer', 'buyer_confirmation_pending')).toEqual(['confirm', 'dispute']);
    for (const s of ['completed', 'cancelled', 'disputed'] as const) expect([...list('buyer', s), ...list('seller', s)]).toEqual([]);
  });
  const created = { kind: 'order.created', created_at: '2026-12-01T01:02:03.456Z' };
  const started = { kind: 'order.in_progress', created_at: '2026-12-02T01:00:00Z' };
  it('keeps the stored times and marks one next step', () => {
    const { steps, end } = orderTimeline('in_progress', [created, started]);
    expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'pending', 'pending']);
    expect(steps[0]!.at).toBe(created.created_at);
    expect(steps[2]!.at).toBeNull();
    expect(end).toBeNull();
  });
  it('a cancelled agreement shows the steps that were not reached, then the cancellation', () => {
    const { steps, end } = orderTimeline('cancelled', [created, { kind: 'order.cancelled', created_at: '2026-12-03T00:00:00Z' }]);
    expect(steps.map((s) => s.state)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled', 'cancelled']);
    expect(end).toEqual({ kind: 'cancelled', at: '2026-12-03T00:00:00Z' });
  });
  it('a reported issue leaves no "next step" and is shown as the end', () => {
    const { steps, end } = orderTimeline('disputed', [created, started, { kind: 'order.disputed', created_at: '2026-12-03T00:00:00Z' }]);
    expect(steps.some((s) => s.state === 'current')).toBe(false);
    expect(end?.kind).toBe('disputed');
  });
});

describe('formatting', () => {
  it('prints amounts exactly, keeps days in Malaysia time and shortens the quotation id', () => {
    expect(money('MYR', '2600')).toBe('MYR 2,600.00');
    expect(money('MYR', 0.5)).toBe('MYR 0.50');
    expect(mytDay('2027-01-17').toISOString()).toBe('2027-01-16T16:00:00.000Z');
    expect(quoteRef('c800aaa2-1111-4222-8333-444455556666')).toBe('Q-C800AAA2');
  });
  it('counts unread notifications under the right conversation', () => {
    const n = unreadByConversation(
      [{ entity_type: 'enquiry', entity_id: 'e1' }, { entity_type: 'quotation', entity_id: 'q1' }, { entity_type: 'order', entity_id: 'o2' }, { entity_type: 'quotation', entity_id: 'unknown' }, { entity_type: 'claim', entity_id: 'e1' }],
      new Map([['q1', 'e1']]), new Map([['o2', 'e2']]));
    expect([...n]).toEqual([['e1', 2], ['e2', 1]]);
  });
});
