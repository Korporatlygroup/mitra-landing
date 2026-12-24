import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, cleanupUsers, createConfirmedUser, resetBootstrapAfterTest, serviceClient, signIn, sql, uniq, type Signed } from './helpers';

// Migration 430: support tickets. Who may read and change what, the email queue, and the file rules.

let reporter: Signed;
let stranger: Signed;
let staff: Signed;
let editor: Signed;
let ticket: { id: string; ref: string };

const form = (extra: Record<string, unknown> = {}) => ({
  client_key: crypto.randomUUID(), kind: 'problem', area: 'posts', subject: 'Photo does not upload', description: 'The upload stops at 40 percent.', ...extra,
});
const file = async (who: Signed) => {
  const r = await serviceClient().rpc('service_register_support_file', {
    p_user: who.user.id, p_kind: 'image', p_mime: 'image/png', p_size: 100, p_sha256: 'a'.repeat(64),
    p_storage_path: `support/${who.user.id}/${uniq('shot')}.png`, p_file_name: 'shot.png',
  });
  expect(r.error).toBeNull();
  return r.data as string;
};
const emails = (id: string) => sql<{ id: string; kind: string; status: string; attempts: number; delivery: string | null }>(
  'select id, kind, status, attempts, delivery from public.support_emails where ticket_id = $1 order by created_at, kind', [id]);
const due = (id: string) => sql(`update public.support_emails set next_attempt_at = now() where ticket_id = $1 and status = 'pending'`, [id]);

/** Claims everything due and returns the emails of one ticket (other rows in a shared database are left to their lock). */
const claim = async (id: string) => ((await serviceClient().rpc('service_claim_support_emails', { p_limit: 50 })).data as { id: string; kind: string; ticket_id: string }[]).filter((e) => e.ticket_id === id);

beforeAll(async () => {
  [reporter, stranger, staff, editor] = await Promise.all(['sup-r', 'sup-x', 'sup-s', 'sup-e'].map(async (p) => signIn(await createConfirmedUser(p))));
  const rows = await sql<{ id: string }>(`select id from public.organisations where type = 'mitra'`);
  const mitra = rows[0]?.id ?? (await sql<{ id: string }>(`insert into public.organisations (name, type) values ('INOK staff', 'mitra') returning id`))[0]!.id;
  await sql(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'admin_support'), ($1, $3, 'admin_editor')`, [mitra, staff.user.id, editor.user.id]);
  await sql(`insert into private.auth_policy (key, enabled) values ('admin_mfa_required', false) on conflict (key) do update set enabled = false`);
});
afterAll(async () => {
  await sql(`update private.auth_policy set enabled = true where key = 'admin_mfa_required'`);
  await cleanupUsers();
  await resetBootstrapAfterTest();
});

describe('support tickets', () => {
  it('saves a report once, with a reference and both emails', async () => {
    expect((await anonClient().rpc('support_submit', { p_data: form() })).error).not.toBeNull();
    const shot = await file(reporter);
    const data = form({
      files: [shot],
      diagnostics: { page: '/en/orders/3f2504e0-4f89-41d3-9a0c-0305e82c3301?token=abc#x', browser: 'Chrome 140', password: 'secret', cookie: 'x', screen: { w: 1 } },
    });
    const r = await reporter.client.rpc('support_submit', { p_data: data });
    expect(r.error).toBeNull();
    ticket = r.data;
    expect(ticket.ref).toMatch(/^INOK-\d+$/);
    expect((await reporter.client.rpc('support_submit', { p_data: data })).data).toEqual(ticket);
    expect((await emails(ticket.id)).map((e) => e.kind).sort()).toEqual(['tech_new', 'user_confirm']);
    const t = (await reporter.client.rpc('support_ticket', { p_ticket: ticket.id })).data;
    expect(t.diagnostics).toEqual({ page: '/en/orders/:id', browser: 'Chrome 140' });
    expect(t.files).toHaveLength(1);
  });

  it('two simultaneous sends make one ticket', async () => {
    const data = form();
    const [a, b] = await Promise.all([1, 2].map(() => reporter.client.rpc('support_submit', { p_data: data })));
    expect(a!.data.id).toBe(b!.data.id);
  });

  it('nobody else can read, answer or open its files, and the tables are closed', async () => {
    for (const who of [stranger, editor]) {
      expect((await who.client.rpc('support_ticket', { p_ticket: ticket.id })).error?.message).toContain('not_found');
      expect((await who.client.rpc('support_reply', { p_ticket: ticket.id, p_body: 'hi' })).error?.message).toContain('not_found');
      expect((await who.client.rpc('admin_support_ticket', { p_ticket: ticket.id })).error?.message).toContain('forbidden');
      expect((await who.client.rpc('admin_support_list', { p_filter: {} })).error?.message).toContain('forbidden');
      expect((await who.client.rpc('admin_support_update', { p_ticket: ticket.id, p_changes: { status: 'closed' } })).error?.message).toContain('forbidden');
      expect((await who.client.rpc('admin_support_message', { p_ticket: ticket.id, p_body: 'x', p_internal: false })).error?.message).toContain('forbidden');
    }
    expect((await reporter.client.rpc('admin_support_ticket', { p_ticket: ticket.id })).error?.message).toContain('forbidden');
    for (const t of ['support_tickets', 'support_messages', 'support_files', 'support_events', 'support_emails']) {
      expect((await reporter.client.from(t).select('*')).error).not.toBeNull();
    }
    expect((await reporter.client.rpc('service_claim_support_emails', { p_limit: 1 })).error).not.toBeNull();
  });

  it('a file opens only after a clean scan, only for its owner and staff, and cannot be borrowed', async () => {
    const id = (await sql<{ id: string }>('select id from public.support_files where ticket_id = $1', [ticket.id]))[0]!.id;
    const open = (who: Signed) => who.client.rpc('support_file_access', { p_file: id });
    expect((await open(staff)).error?.message).toContain('not_found');
    expect((await open(reporter)).error?.message).toContain('not_found');
    await serviceClient().rpc('service_finish_support_scan', { p_id: id, p_result: 'clean', p_engine: 'test' });
    expect((await open(staff)).error).toBeNull();
    expect((await open(reporter)).error).toBeNull();
    expect((await open(stranger)).error?.message).toContain('not_found');
    await serviceClient().rpc('service_finish_support_scan', { p_id: id, p_result: 'infected', p_engine: 'test' });
    expect((await open(staff)).error?.message).toContain('not_found');
    expect((await serviceClient().rpc('service_list_support_purges', { p_limit: 100 })).data).toHaveLength(1);
    // another person's upload, or one already used, is refused and nothing is saved
    const theirs = await file(stranger);
    expect((await reporter.client.rpc('support_submit', { p_data: form({ files: [theirs] }) })).error?.message).toContain('support_file_missing');
    expect((await reporter.client.rpc('support_reply', { p_ticket: ticket.id, p_body: 'x', p_files: [id] })).error?.message).toContain('support_file_missing');
  });

  it('staff answer; notes stay internal; the reporter is told and can reopen', async () => {
    expect((await staff.client.rpc('admin_support_message', { p_ticket: ticket.id, p_body: 'Known bug, see build log', p_internal: true })).error).toBeNull();
    expect((await staff.client.rpc('admin_support_message', { p_ticket: ticket.id, p_body: 'Which phone do you use?', p_internal: false, p_status: 'awaiting_user' })).error).toBeNull();
    const mine = (await reporter.client.rpc('support_ticket', { p_ticket: ticket.id })).data;
    expect(mine.status).toBe('awaiting_user');
    expect(mine.messages.map((m: { body: string }) => m.body)).toEqual(['Which phone do you use?']);
    expect(JSON.stringify(mine)).not.toContain('build log');
    expect((await reporter.client.from('notifications').select('kind').eq('entity_id', ticket.id)).data?.map((n) => n.kind)).toEqual(['support.reply']);

    expect((await reporter.client.rpc('support_reply', { p_ticket: ticket.id, p_body: 'A Pixel 9' })).error).toBeNull();
    expect((await staff.client.rpc('admin_support_ticket', { p_ticket: ticket.id })).data.status).toBe('under_review');
    expect((await staff.client.rpc('admin_support_update', { p_ticket: ticket.id, p_changes: { status: 'resolved', priority: 'high', assigned_to: staff.user.id } })).error).toBeNull();
    expect((await staff.client.rpc('admin_support_update', { p_ticket: ticket.id, p_changes: { assigned_to: stranger.user.id } })).error?.message).toContain('invalid_data');
    expect((await reporter.client.rpc('support_reply', { p_ticket: ticket.id, p_body: 'Still broken' })).error?.message).toContain('support_reopen_first');
    expect((await reporter.client.rpc('support_reply', { p_ticket: ticket.id, p_body: 'Still broken', p_reopen: true })).error).toBeNull();
    const all = (await staff.client.rpc('admin_support_ticket', { p_ticket: ticket.id })).data;
    expect(all.status).toBe('under_review');
    expect(all.events.map((e: { action: string }) => e.action)).toEqual(['submitted', 'status', 'status', 'status', 'priority', 'assigned', 'reopened']);
    expect(await sql(`select 1 from public.audit_log where entity_id = $1 and action like 'support.%'`, [ticket.id])).not.toHaveLength(0);
  });

  it('staff search and filters', async () => {
    const list = async (f: Record<string, unknown>) => (await staff.client.rpc('admin_support_list', { p_filter: f })).data;
    expect((await list({ q: ticket.ref })).tickets.map((t: { id: string }) => t.id)).toEqual([ticket.id]);
    expect((await list({ q: ticket.ref, kind: 'suggestion' })).total).toBe(0);
    expect((await list({ q: ticket.ref, status: 'closed' })).total).toBe(0);
    expect((await list({ q: ticket.ref, assigned: 'me', priority: 'high', area: 'posts' })).total).toBe(1);
    expect((await list({ q: '%' })).total).toBe(0);
  });

  it('emails: claimed once, retried after a failure, never sent twice, and delivery is recorded', async () => {
    const id = (await reporter.client.rpc('support_submit', { p_data: form({ kind: 'suggestion' }) })).data.id as string;
    const svc = serviceClient();
    const first = await claim(id);
    // the test address is on a reserved domain, so only the support inbox is mailed
    expect(first.map((e) => e.kind)).toEqual(['tech_new']);
    expect(await claim(id)).toHaveLength(0);
    await svc.rpc('service_mark_support_email', { p_id: first[0]!.id, p_ok: false, p_error: 'resend_500', p_provider: null });
    expect(await claim(id)).toHaveLength(0);
    await due(id);
    const second = await claim(id);
    expect(second.map((e) => e.id)).toEqual([first[0]!.id]);
    const provider = uniq('re');
    await svc.rpc('service_mark_support_email', { p_id: first[0]!.id, p_ok: true, p_error: null, p_provider: provider });
    await svc.rpc('service_support_email_event', { p_provider: provider, p_event: 'delivered' });
    await svc.rpc('service_support_email_event', { p_provider: provider, p_event: 'delayed' });
    const [tech] = (await emails(id)).filter((e) => e.kind === 'tech_new');
    expect(tech).toMatchObject({ status: 'sent', attempts: 2, delivery: 'delivered' });
    expect((await staff.client.rpc('admin_support_retry_email', { p_email: tech!.id })).error?.message).toContain('not_found');
  });

  it('gives up after eight tries, and staff can start it again', async () => {
    const id = (await reporter.client.rpc('support_submit', { p_data: form({ kind: 'complaint' }) })).data.id as string;
    for (let n = 0; n < 8; n++) {
      await due(id);
      const [e] = await claim(id);
      await serviceClient().rpc('service_mark_support_email', { p_id: e!.id, p_ok: false, p_error: 'resend_500', p_provider: null });
    }
    const tech = (await emails(id)).find((e) => e.kind === 'tech_new')!;
    expect(tech.status).toBe('failed');
    expect((await staff.client.rpc('admin_support_list', { p_filter: { kind: 'support' } })).data.tickets.find((t: { id: string }) => t.id === id).email_failed).toBe(true);
    expect((await staff.client.rpc('admin_support_retry_email', { p_email: tech.id })).error).toBeNull();
    expect((await claim(id)).map((e) => e.id)).toEqual([tech.id]);
  });

  it('limits how many reports one person can send in an hour', async () => {
    let last: string | undefined;
    for (let n = 0; n < 11 && !last; n++) last = (await stranger.client.rpc('support_submit', { p_data: form() })).error?.message;
    expect(last).toContain('rate_limited');
  });
});
