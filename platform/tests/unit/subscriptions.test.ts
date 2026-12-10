import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyWebhook } from '@/lib/webhook-signature';
import { buildDigest, runNewsDigestOnce } from '@/server/news-digest';

const key = Buffer.from('test-signing-key-0123456789');
const secret = `whsec_${key.toString('base64')}`;
const sign = (id: string, ts: number, body: string) => `v1,${createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')}`;

describe('bounce and complaint webhook signature', () => {
  const now = 1_800_000_000_000;
  const ts = now / 1000;
  const body = '{"type":"email.complained"}';
  const headers = { id: 'msg_1', timestamp: String(ts), signature: sign('msg_1', ts, body) };
  it('accepts a correct signature', async () => expect(await verifyWebhook(secret, headers, body, now)).toBe(true));
  it('refuses a changed body, an old message, a missing header or a wrong secret', async () => {
    expect(await verifyWebhook(secret, headers, `${body} `, now)).toBe(false);
    expect(await verifyWebhook(secret, headers, body, now + 600_000)).toBe(false);
    expect(await verifyWebhook(secret, { ...headers, signature: null }, body, now)).toBe(false);
    expect(await verifyWebhook('whsec_%%%', headers, body, now)).toBe(false);
  });
});

describe('news digest', () => {
  const candidate = { user_id: 'u1', email: 'a@example.test', language: 'en' as const, token: '00000000-0000-4000-8000-000000000001', topics: ['equipment'], frequency: 'fortnightly' as const };
  const post = { id: 'p1', title: 'Title', summary: 'Summary', category: 'grants' };
  const run = async (posts: unknown[], extra: Record<string, unknown> = {}) => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    const sent: { headers?: Record<string, string>; text: string }[] = [];
    const out = await runNewsDigestOnce({
      siteUrl: 'https://app.example.test',
      now: new Date('2026-12-10T00:00:00Z'),
      mailer: { send: async (m) => void sent.push(m) },
      rpc: (async (name: string, args?: Record<string, unknown>) => {
        calls.push([name, args]);
        return { data: name === 'news_digest_candidates' ? [{ ...candidate, ...extra }] : name === 'news_digest_items' ? posts : true, error: null };
      }) as never,
    });
    return { out, calls, sent };
  };
  it('looks back two weeks for a fortnightly subscriber and sends one email with a one-click unsubscribe', async () => {
    const { out, calls, sent } = await run([post]);
    expect(out.sent).toBe(1);
    expect(calls.find((c) => c[0] === 'news_digest_items')![1]!.p_since).toBe('2026-11-26T00:00:00.000Z');
    expect(sent[0]!.headers!['List-Unsubscribe']).toContain('/api/v1/email/unsubscribe?token=');
    expect(sent[0]!.text).toContain('/api/v1/email/unsubscribe');
  });
  it('does not repeat items: looks only at what was published since the last email', async () => {
    const { calls } = await run([post], { last_sent: '2026-11-30T00:00:00Z' });
    expect(calls.find((c) => c[0] === 'news_digest_items')![1]!.p_since).toBe('2026-11-30T00:00:00.000Z');
  });
  it('sends nothing when there is nothing relevant', async () => {
    const { out, calls, sent } = await run([]);
    expect(sent).toHaveLength(0);
    expect(out.skippedNoPosts).toBe(1);
    expect(calls.some((c) => c[0] === 'news_digest_claim')).toBe(false);
  });
  it('builds in the reader language', () => expect(buildDigest({ language: 'ms', token: candidate.token }, [post], 'https://x.test').text).toContain('lang=ms'));
});
