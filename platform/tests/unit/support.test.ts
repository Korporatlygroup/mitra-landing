import { describe, expect, it, vi } from 'vitest';
import { describeAgent, safePage, supportVideoKind } from '@/lib/support';
import { createResendMailer, MailSendError } from '@/server/mailer';
import { buildSupportEmail, runSupportEmailsOnce, type ClaimedSupportEmail } from '@/server/support-email';

const ID = '22222222-2222-4222-8222-222222222222';
const row = (over: Partial<ClaimedSupportEmail> = {}): ClaimedSupportEmail => ({
  id: '11111111-1111-4111-8111-111111111111', kind: 'tech_new', attempts: 1, ticket_id: ID, ref: 'INOK-1001', ticket_kind: 'problem', area: 'marketplace',
  subject: 'Photos do not open', description: 'I tap a photo <b>and</b> nothing happens', steps: '1. Open Marketplace', diagnostics: { page: '/en/marketplace', browser: 'Chrome 140' },
  status: 'submitted', created_at: '2026-12-24T02:00:00Z', reporter_name: 'Devi', reporter_email: 'devi@example.test', language: 'ms', org_name: 'Kedai Devi', message: null, files: 2, ...over,
});
const SITE = 'https://app.example.test';
const INBOX = 'inbox@example.test';

describe('support emails', () => {
  it('gives the support inbox the whole report and a sign-in link, never a file or raw HTML', () => {
    const m = buildSupportEmail(row(), SITE, INBOX);
    expect(m.to).toBe(INBOX);
    expect(m.subject).toBe('[INOK-1001] Problem: Photos do not open');
    for (const part of ['INOK-1001', 'Marketplace', 'Devi (devi@example.test)', 'Kedai Devi', '24 Dec 2026', '1. Open Marketplace', 'Chrome 140', `${SITE}/en/admin/support/${ID}`]) expect(m.text).toContain(part);
    expect(m.html).toContain('&lt;b&gt;and&lt;/b&gt;');
    expect(m.html).not.toContain('<b>and</b>');
    expect(JSON.stringify(m)).not.toMatch(/support-files|storage\/v1|token=/);
    expect(m.idempotencyKey).toBe('support-email/11111111-1111-4111-8111-111111111111');
  });
  it('a typed subject cannot add a mail header', () => {
    expect(buildSupportEmail(row({ subject: 'Hi\r\nBcc: x@example.test' }), SITE, INBOX).subject).not.toMatch(/[\r\n]/);
  });
  it('confirms to the reporter in their language, with the reference and their own ticket link', () => {
    const subjects = (['en', 'ms', 'ta', 'zh-Hans'] as const).map((language) => {
      const m = buildSupportEmail(row({ kind: 'user_confirm', language }), SITE, INBOX);
      expect(m.to).toBe('devi@example.test');
      expect(m.text).toContain(`${SITE}/${language}/support/tickets/${ID}`);
      expect(m.text).not.toContain('/admin/');
      expect(m.subject).toContain('INOK-1001');
      return m.subject;
    });
    expect(new Set(subjects).size).toBe(4);
  });
  it('records a sent email with the provider id, and a failure with its reason, without stopping the others', async () => {
    const marks: Record<string, unknown>[] = [];
    const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
      if (name === 'service_mark_support_email') marks.push(args!);
      return { data: name === 'service_claim_support_emails' ? [row(), row({ id: 'b', kind: 'user_confirm' })] : null, error: null };
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.fn().mockRejectedValueOnce(new MailSendError(503)).mockResolvedValueOnce('msg_9');
    const out = await runSupportEmailsOnce({ rpc: rpc as never, mailer: { send } as never, siteUrl: SITE, supportEmail: INBOX });
    expect(out).toEqual({ claimed: 2, accepted: 1, failed: 1 });
    expect(marks[0]).toMatchObject({ p_ok: false, p_error: 'resend_503' });
    expect(marks[1]).toMatchObject({ p_ok: true, p_provider: 'msg_9' });
    expect(JSON.stringify(log.mock.calls)).not.toContain('example.test');
    log.mockRestore();
  });
  it('without a support address the report waits as a failure instead of going nowhere', async () => {
    const marks: Record<string, unknown>[] = [];
    const rpc = async (name: string, args?: Record<string, unknown>) => (name === 'service_mark_support_email' && marks.push(args!), { data: [row()], error: null });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const send = vi.fn();
    await runSupportEmailsOnce({ rpc: rpc as never, mailer: { send } as never, siteUrl: SITE, supportEmail: undefined });
    expect(send).not.toHaveBeenCalled();
    expect(marks[0]).toMatchObject({ p_ok: false, p_error: 'support_email_not_configured' });
    log.mockRestore();
  });
  it('goes out through the existing Resend mailer with a duplicate guard', async () => {
    const f = vi.fn(async () => new Response('{"id":"m"}', { status: 200 }));
    await createResendMailer({ RESEND_API_KEY: 'k' }, f as unknown as typeof fetch).send(buildSupportEmail(row(), SITE, INBOX));
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toMatch(/^support-email\//);
  });
});

describe('what a report may carry', () => {
  it('a page address loses its ids, query and hash', () => {
    const p = safePage('/en/enquiries/3f2504e0-4f89-41d3-9a0c-0305e82c3301?token=abc#x')!;
    expect(p).toMatch(/^\/en\/enquiries\//);
    expect(p).not.toMatch(/3f2504e0|token|#/);
    expect(safePage('')).toBeNull();
  });
  it('names the browser and system only', () => {
    expect(describeAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36')).toEqual({ browser: 'Chrome 140', os: expect.stringContaining('Windows') });
  });
  it('knows a video by its bytes, not its name', () => {
    expect(supportVideoKind(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0]))?.mime).toBe('video/webm');
    expect(supportVideoKind(new TextEncoder().encode('MZ this is a program'))).toBeNull();
    expect(supportVideoKind(new TextEncoder().encode('\0\0\0\u0018ftypheic0000'))).toBeNull();
  });
});
