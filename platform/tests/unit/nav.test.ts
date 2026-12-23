import { describe, expect, it } from 'vitest';
import { MESSAGES } from '@/i18n/messages';
import { buildNav, currentKey, NAV_LABEL_KEYS, switchTarget, workTabKey, type NavInput } from '@/lib/nav';
import { KNOWN_KINDS, GOV_CATEGORIES, notificationActionKey, notificationLabelKey, notificationTarget } from '@/lib/notification-ui';
import type { NotificationRow } from '@/server/services/verification';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';
const nav = (over: Partial<NavInput>) => buildNav({ kind: 'buyer', orgId: null, businessOrgId: null, canReadVerification: false, isStaff: false, unread: 0, newRequests: 0, ...over }, (k) => k);
const biz = (over: Partial<NavInput> = {}) => nav({ kind: 'business', orgId: A, businessOrgId: A, canReadVerification: true, ...over });
const keys = (n: ReturnType<typeof nav>) => Object.fromEntries(n.groups.map((g) => [g.key, g.items.map((i) => i.key)]));
const lookup = (l: 'en' | 'ms' | 'ta', key: string) => key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), MESSAGES[l]);

describe('side menu grouping', () => {
  it('a business sees the five task groups in order', () => {
    expect(keys(biz())).toEqual({
      overview: ['home', 'work', 'notifications'],
      business: ['b360', 'profile', 'listing', 'products', 'posts', 'verification', 'team'],
      support: ['matches', 'gov', 'saved', 'news'],
      account: ['settings', 'help', 'guides'],
    });
  });
  it('Work has one side-menu entry and its sections are tabs, by role', () => {
    const tabKeys = (n: ReturnType<typeof nav>) => n.work.map((w) => w.key);
    const shared = ['requests', 'messages', 'quotations', 'orders'];
    expect(tabKeys(biz())).toEqual(['overview', 'buy', 'customers', 'wholesale', 'india', 'post', ...shared]);
    expect(tabKeys(nav({ orgId: B }))).toEqual(['overview', 'buy', 'sell', 'wholesale', 'india', 'post', ...shared]);
    expect(tabKeys(nav({ kind: 'partner', orgId: A }))).toEqual(['overview', 'wholesale', ...shared]);
    expect(keys(nav({ kind: 'partner', orgId: A })).work).toEqual(['prequests']);
  });
  it('a person without any organisation gets no My business group, and Sell on INOK starts a business', () => {
    const n = nav({});
    expect(Object.keys(keys(n))).toEqual(['overview', 'support', 'account']);
    expect(n.work.find((w) => w.key === 'sell')!.href).toBe('/list-your-business');
  });
  it('a buyer who also has a business sells through that business', () => {
    expect(nav({ orgId: B, businessOrgId: A }).work.find((w) => w.key === 'sell')!.href).toBe(`/orgs/${A}/business/requests`);
  });
  it.each([['business', biz({ isStaff: true })], ['partner', nav({ kind: 'partner', orgId: A, isStaff: true })], ['buyer', nav({ orgId: B, isStaff: true })], ['new', nav({})]] as const)('%s: no destination is listed twice in the menu or in the Work tabs', (_k, n) => {
    const menu = n.groups.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(menu).size).toBe(menu.length);
    expect(new Set(n.work.map((w) => w.href)).size).toBe(n.work.length);
  });
  it.each([
    ['/deals', 'overview'],
    ['/directory', 'buy'],
    ['/search', 'buy'],
    ['/directory/some-business', null],
    [`/orgs/${A}/business/requests`, 'customers'],
    [`/orgs/${A}/business/requests/board`, 'customers'],
    [`/orgs/${A}/business/requests/${R}`, null],
    ['/sourcing', 'wholesale'],
    ['/catalogue', 'india'],
    ['/catalogue/saved', 'india'],
    ['/requests/new', 'post'],
    ['/requests', 'requests'],
    [`/requests/${R}`, null],
    ['/enquiries', 'messages'],
    ['/enquiries/quotation', 'quotations'],
    [`/enquiries/quotation/${R}`, null],
    ['/orders', 'orders'],
    ['/notifications', null],
  ])('Work tabs on %s mark %s', (path, key) => expect(workTabKey(path, biz().work)).toBe(key));
  it('Verification and Administration appear only with the permission', () => {
    expect(keys(biz({ canReadVerification: false })).business).not.toContain('verification');
    expect(keys(biz()).admin).toBeUndefined();
    expect(keys(biz({ isStaff: true })).admin).toContain('adminReviews');
  });
  it('the phone bar gives Home, buying, selling and messages', () => {
    expect(biz().tabs.map((t) => t.href)).toEqual(['/', '/directory', `/orgs/${A}/business/requests`, '/enquiries']);
    expect(nav({ kind: 'partner', orgId: A }).tabs.map((t) => t.key)).toEqual(['home', 'requests', 'products']);
  });
  it('every label exists in English, Malay and Tamil', () => {
    for (const l of ['en', 'ms', 'ta'] as const) for (const k of NAV_LABEL_KEYS) expect(typeof lookup(l, k), `${l} ${k}`).toBe('string');
    const used = new Set<string>();
    for (const i of [{ kind: 'business', orgId: A, canReadVerification: true, isStaff: true }, { kind: 'partner', orgId: A }, {}] as Partial<NavInput>[]) buildNav({ kind: 'buyer', orgId: null, businessOrgId: null, canReadVerification: false, isStaff: false, unread: 0, newRequests: 0, ...i }, (k) => (used.add(k), k));
    expect([...used].filter((k) => !(NAV_LABEL_KEYS as readonly string[]).includes(k))).toEqual([]);
  });
});

describe('current page', () => {
  const items = biz().groups.flatMap((g) => g.items);
  it.each([
    ['/', 'home'],
    ['/business-help/saved', 'saved'],
    ['/business-help/find', 'matches'],
    ['/business-help', 'gov'],
    ['/business-help/settings', 'settings'],
    ['/catalogue', 'work'],
    ['/catalogue/saved', 'work'],
    ['/directory', 'work'],
    [`/enquiries/${R}`, 'work'],
    [`/orgs/${A}/business`, 'profile'],
    [`/orgs/${A}/business/listing`, 'profile'],
    [`/orgs/${A}/business/listings`, 'listing'],
    [`/orgs/${A}/business/preview`, 'listing'],
    [`/orgs/${A}/business/onboarding`, 'profile'],
    [`/orgs/${A}/business/requests/board`, 'work'],
  ])('%s marks %s', (path, key) => expect(currentKey(path, items)).toBe(key));
  it('an unknown page marks nothing', () => expect(currentKey('/privacy', items)).toBeNull());
});

describe('switching business or role keeps the place', () => {
  const toBiz = { id: B, type: 'business' };
  it.each([
    [`/orgs/${A}/business/products`, `/orgs/${B}/business/products`],
    [`/orgs/${A}/business/requests/${R}`, `/orgs/${B}/business/requests`],
    [`/orgs/${A}/business`, `/orgs/${B}/business`],
    [`/orgs/${A}/business/onboarding`, `/orgs/${B}/business`],
    [`/orgs/${A}/members`, `/orgs/${B}/members`],
    [`/orgs/${A}/partner/products`, `/orgs/${B}/business`],
    ['/deals', '/deals'],
    ['/', '/'],
    ['/business-help/saved', '/business-help/saved'],
    [`/enquiries/quotation/${R}`, '/enquiries'],
    [`/orders/${R}`, '/orders'],
    ['/admin/users', `/orgs/${B}/business`],
    ['//evil.example', `/orgs/${B}/business`],
    ['https://evil.example', `/orgs/${B}/business`],
    ['/\\evil.example', `/orgs/${B}/business`],
    [null, `/orgs/${B}/business`],
  ])('%s -> %s', (from, to) => expect(switchTarget(from, toBiz)).toBe(to));
  it('a business page has no equivalent for a buyer', () => expect(switchTarget(`/orgs/${A}/business/products`, { id: B, type: 'buyer' })).toBe('/requests'));
});

describe('notifications say what happened and what to do', () => {
  const all = [...[...KNOWN_KINDS].map((k) => k.replace('_', '.')), ...[...GOV_CATEGORIES].map((c) => `gov.${c}`), 'never.seen'];
  it.each(['en', 'ms', 'ta'] as const)('%s has both sentences for every kind', (l) => {
    for (const k of all) for (const key of [notificationLabelKey(k), notificationActionKey(k)]) expect(typeof lookup(l, key), `${l} ${key}`).toBe('string');
  });
  const row = (o: Partial<NotificationRow>) => ({ id: 'n', kind: 'x', entity_type: null, entity_id: R, org_id: A, read_at: null, created_at: '', ...o }) as NotificationRow;
  it.each([
    ['quote.sent', 'quotation', `/enquiries/quotation/${R}`],
    ['enquiry.message', 'enquiry', `/enquiries/${R}`],
    ['news.match', 'news_post', `/news/${R}`],
    ['referral.proposed', 'referral', '/enquiries'],
    ['sourcing.received', 'sourcing_request', `/orgs/${A}/partner/requests/${R}`],
    ['sourcing.acknowledged', 'sourcing_request', `/catalogue/requests/${R}`],
  ])('%s opens its record', (kind, entity_type, to) => expect(notificationTarget(row({ kind, entity_type }))).toBe(to));
});
