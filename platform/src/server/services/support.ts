import type { AdminTicket, AdminTicketList, Ticket, TicketSummary } from '@/lib/support';
import { failFrom, ok, type Db, type Result } from './result';

/** Help & Feedback. Every call runs as the signed-in person; the database decides what they may see and do. */

const read = async <T>(call: PromiseLike<{ data: unknown; error: Parameters<typeof failFrom>[0] | null }>): Promise<Result<T>> => {
  const { data, error } = await call;
  return error ? failFrom(error) : ok(data as T);
};

export const submitTicket = (db: Db, data: Record<string, unknown>) => read<{ id: string; ref: string }>(db.rpc('support_submit', { p_data: data }));
export const listMyTickets = (db: Db, limit = 20, offset = 0) => read<{ total: number; tickets: TicketSummary[] }>(db.rpc('support_my_tickets', { p_limit: limit, p_offset: offset }));
export const getTicket = (db: Db, id: string) => read<Ticket>(db.rpc('support_ticket', { p_ticket: id }));
export const replyToTicket = (db: Db, id: string, body: string, files: string[], reopen: boolean) =>
  read<null>(db.rpc('support_reply', { p_ticket: id, p_body: body, p_files: files, p_reopen: reopen }));

export const adminListTickets = (db: Db, filter: Record<string, string>) => read<AdminTicketList>(db.rpc('admin_support_list', { p_filter: filter }));
export const adminGetTicket = (db: Db, id: string) => read<AdminTicket>(db.rpc('admin_support_ticket', { p_ticket: id }));
export const adminUpdateTicket = (db: Db, id: string, changes: Record<string, string>) => read<null>(db.rpc('admin_support_update', { p_ticket: id, p_changes: changes }));
export const adminTicketMessage = (db: Db, id: string, body: string, internal: boolean, status: string | null) =>
  read<null>(db.rpc('admin_support_message', { p_ticket: id, p_body: body, p_internal: internal, p_status: status }));
export const adminRetryEmail = (db: Db, id: string) => read<null>(db.rpc('admin_support_retry_email', { p_email: id }));
export async function adminOpenTicketCount(db: Db): Promise<number> {
  const r = await read<number>(db.rpc('admin_support_open_count'));
  return r.ok ? r.data : 0;
}
