import { describe, expect, it, vi } from 'vitest';
import { buildActivitySummary, groupOf, linkPath, runActivitySummariesOnce, type ClaimedSummary, type SummaryItem } from '@/server/activity-summary';
import { createResendMailer, MailConfigError, MailSendError, type Mailer } from '@/server/mailer';
import { withUsage } from '@/server/tracked-mailer';

const id = '22222222-2222-4222-8222-222222222222';
const item = (over: Partial<SummaryItem> = {}): SummaryItem => ({ kind: 'enquiry.message', count: 20, entity_type: 'enquiry', entity_id: id, org_id: null, ...over });
const row = (over: Partial<ClaimedSummary> = {}): ClaimedSummary => ({
  summary_id: '11111111-1111-4111-8111-111111111111', email: 'person@example.test', language: 'en', items: [item()], unsubscribe_token: '33333333-3333-4333-8333-333333333333', attempts: 1, ...over,
});
const resend = (res: Response, used?: (n: number) => void) => createResendMailer({ RESEND_API_KEY: 'k' }, (async () => res) as unknown as typeof fetch, used);
const msg = { to: 'a@example.test', subject: 'S', text: 'T' };

describe('Resend mailer', () => {
  it('refuses to start without a key', () => { expect(() => createResendMailer({})).toThrow(MailConfigError); });
  it('posts with the bearer key, INOK sender and an idempotency key, and returns the message id', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 }));
    expect(await createResendMailer({ RESEND_API_KEY: 're_test_key' }, f as unknown as typeof fetch).send({ ...msg, idempotencyKey: 'k1' })).toBe('msg_1');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_test_key', 'Idempotency-Key': 'k1' });
    expect(JSON.parse(init.body as string)).toMatchObject({ from: 'INOK <no-reply@mail.inok.my>', to: ['a@example.test'] });
  });
  it('a refusal carries only the status, a network failure is status 0', async () => {
    const err = await resend(new Response('{"message":"secret about person@example.test"}', { status: 422 })).send(msg).catch((e) => e);
    expect(String(err.message)).toBe('resend_422');
    expect(JSON.stringify(err)).not.toContain('person@example.test');
    const down = createResendMailer({ RESEND_API_KEY: 'k' }, (async () => { throw new Error('boom'); }) as unknown as typeof fetch);
    expect(((await down.send(msg).catch((e) => e)) as MailSendError).status).toBe(0);
  });
  it('tells a used-up daily limit from the short per-second limit', async () => {
    const daily = await resend(new Response('{"name":"daily_quota_exceeded"}', { status: 429 })).send(msg).catch((e) => e);
    expect(daily).toMatchObject({ quota: true, message: 'quota_exceeded' });
    const fast = await resend(new Response('{"name":"rate_limit_exceeded"}', { status: 429 })).send(msg).catch((e) => e);
    expect(fast).toMatchObject({ quota: false, message: 'resend_429' });
  });
  it('reports the use of the whole account', async () => {
    const used = vi.fn();
    await resend(new Response('{"id":"m"}', { status: 200, headers: { 'x-resend-daily-quota': '81' } }), used).send(msg);
    expect(used).toHaveBeenCalledWith(81);
  });
});

describe('usage tracking', () => {
  it('records each send, and a failed record never fails the email', async () => {
    const record = vi.fn(async () => { throw new Error('db down'); });
    const m = withUsage((on) => ({ send: async () => { on(42); return 'm1'; } }) as Mailer, 'optional', record);
    expect(await m.send(msg)).toBe('m1');
    expect(record).toHaveBeenCalledWith({ optional: true, ok: true, used: 42, quota: false });
  });
  it('records a full quota and still reports the failure', async () => {
    const record = vi.fn(async () => undefined);
    const m = withUsage(() => ({ send: async () => { throw new MailSendError(429, true); } }) as Mailer, 'essential', record);
    await expect(m.send(msg)).rejects.toThrow('quota_exceeded');
    expect(record).toHaveBeenCalledWith({ optional: false, ok: false, used: null, quota: true });
  });
});

describe('summary content', () => {
  it('puts everything waiting into one email, with no details', () => {
    const m = buildActivitySummary(row({ items: [item(), item({ kind: 'enquiry.opened', count: 1 }), item({ kind: 'quote.sent', count: 2, entity_type: 'quotation' })] }), 'https://app.inok.my/');
    expect(m.subject).toBe('INOK: 23 things are waiting for you');
    expect(m.text).toContain('- 21 unread messages and enquiries\n- 2 quotation updates');
    expect(m.text).toContain('https://app.inok.my/en/notifications');
    expect(m.text).not.toContain(id);
    expect(m.idempotencyKey).toBe('activity-summary/11111111-1111-4111-8111-111111111111');
    expect(m.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(m.headers?.['List-Unsubscribe']).toContain('&list=activity');
  });
  it('writes in all four languages and falls back to English', () => {
    const subject = (language: string) => buildActivitySummary(row({ language }), 'https://x.test').subject;
    expect(subject('ms')).toBe('INOK: 20 perkara menunggu anda');
    expect(subject('zh-Hans')).toContain('20');
    expect(new Set(['en', 'ms', 'ta', 'zh-Hans'].map(subject)).size).toBe(4);
    expect(subject('xx')).toBe(subject('en'));
  });
  it('links straight to a single thing, and never builds a path from a malformed id', () => {
    expect(linkPath([item()])).toBe(`/enquiries/${id}`);
    expect(linkPath([item({ entity_id: '../../admin?x=1' })])).toBe('/notifications');
    expect(linkPath([item({ entity_id: null })])).toBe('/notifications');
  });
  it('groups kinds written with dots or underscores', () => {
    expect([groupOf('quote.sent'), groupOf('listing_approved'), groupOf('sourcing.message'), groupOf('something.new')]).toEqual(['quote', 'review', 'message', 'other']);
  });
  it('refuses an address with control characters or several recipients', () => {
    expect(() => buildActivitySummary(row({ email: 'a@example.test\r\nbcc:x@y.test' }), 'https://x.test')).toThrow();
    expect(() => buildActivitySummary(row({ email: 'a@example.test, b@example.test' }), 'https://x.test')).toThrow();
  });
});

describe('delivery run', () => {
  const setup = (rows: ClaimedSummary[]) => {
    const calls: [string, Record<string, unknown>][] = [];
    const rpc = vi.fn(async (name: string, args: Record<string, unknown> = {}) => { calls.push([name, args]); return { data: name === 'claim_activity_summaries' ? rows : null, error: null }; });
    return { rpc: rpc as never, calls };
  };
  it('marks sent only after the provider accepted, and keeps going after a failure', async () => {
    const { rpc, calls } = setup([row({ summary_id: 'a' }), row({ summary_id: 'b' })]);
    const send = vi.fn().mockRejectedValueOnce(new MailSendError(429, true)).mockResolvedValueOnce('msg_2');
    expect(await runActivitySummariesOnce({ rpc, mailer: { send }, siteUrl: 'https://x.test' })).toMatchObject({ claimed: 2, accepted: 1, failed: 1 });
    expect(calls[1]).toEqual(['mark_activity_summary', { p_id: 'a', p_ok: false, p_error: 'quota_exceeded', p_provider: null }]);
    expect(calls[2]).toEqual(['mark_activity_summary', { p_id: 'b', p_ok: true, p_error: null, p_provider: 'msg_2' }]);
  });
  it('claims nothing when no mailer is configured', async () => {
    const { rpc, calls } = setup([row()]);
    expect((await runActivitySummariesOnce({ rpc, mailer: null, siteUrl: 'https://x.test' })).email_unavailable).toBe(true);
    expect(calls).toEqual([]);
  });
  it('fails the run when the claim itself fails', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'down' } })) as never;
    await expect(runActivitySummariesOnce({ rpc, mailer: { send: vi.fn() }, siteUrl: 'x' })).rejects.toThrow(/claim/);
  });
});
