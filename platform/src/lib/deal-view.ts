/**
 * Display rules for the buyer-seller workflow: what a quotation version is today, which actions each side may be offered,
 * the agreement timeline and per-conversation "new activity" counts. Pure functions: the database still decides every action
 * (respond_to_quote, withdraw_quote, order_action); these only keep the screens from offering what it would refuse.
 */
import { effectiveStatus } from '@/server/services/quote-state';

export type Side = 'buyer' | 'seller';

export interface QuoteHead { id: string; status: string; current_version_id: string | null; accepted_version_id: string | null }
export interface VersionHead { id: string; version_number: number; valid_until: string }

/** A version's state. `superseded` is a version a newer one replaced: it was never withdrawn on its own and can never be accepted. */
export type VersionKey = 'sent' | 'accepted' | 'declined' | 'withdrawn' | 'expired' | 'revision_requested' | 'draft' | 'superseded';
export interface VersionState { key: VersionKey; current: boolean; accepted: boolean; supersededBy: number | null }

export function versionState(quote: QuoteHead, version: VersionHead, all: VersionHead[], now: Date): VersionState {
  const accepted = quote.accepted_version_id === version.id;
  if (version.id !== quote.current_version_id) {
    const newer = all.filter((v) => v.version_number > version.version_number).sort((a, b) => a.version_number - b.version_number)[0];
    return { key: 'superseded', current: false, accepted, supersededBy: newer?.version_number ?? null };
  }
  return { key: effectiveStatus(quote.status, version.valid_until, now) as VersionKey, current: true, accepted, supersededBy: null };
}

export type QuoteAction = 'accept' | 'decline' | 'request_revision' | 'withdraw' | 'revise';

/** Actions the database would allow for this version, this side, right now. Never anything for an old or accepted version. */
export function quoteActions(side: Side, state: VersionState, canDraft: boolean): QuoteAction[] {
  if (!state.current) return [];
  if (side === 'buyer') return state.key === 'sent' ? ['accept', 'request_revision', 'decline'] : [];
  const out: QuoteAction[] = [];
  if (state.key === 'sent') out.push('withdraw');
  if (canDraft) out.push('revise');
  return out;
}

export type OrderStatus = 'agreed' | 'in_progress' | 'buyer_confirmation_pending' | 'completed' | 'cancelled' | 'disputed';
export type OrderActionKey = 'start' | 'mark_delivered' | 'confirm' | 'dispute' | 'cancel';

/** The same transitions as public.order_action (fixed per status and side). */
export function orderActions(side: Side, status: OrderStatus): { action: OrderActionKey; note?: 'required' | 'optional' }[] {
  const out: { action: OrderActionKey; note?: 'required' | 'optional' }[] = [];
  if (side === 'seller' && status === 'agreed') out.push({ action: 'start' });
  if (side === 'seller' && status === 'in_progress') out.push({ action: 'mark_delivered', note: 'required' });
  if (side === 'buyer' && status === 'buyer_confirmation_pending') out.push({ action: 'confirm' });
  if (side === 'buyer' && (status === 'in_progress' || status === 'buyer_confirmation_pending')) out.push({ action: 'dispute', note: 'required' });
  if (status === 'agreed') out.push({ action: 'cancel', note: 'optional' });
  return out;
}

export type StepKey = 'created' | 'started' | 'delivered' | 'confirmed' | 'completed';
export type StepState = 'done' | 'current' | 'pending' | 'cancelled';
export interface TimelineStep { key: StepKey; state: StepState; at: string | null }
export interface TimelineEnd { kind: 'cancelled' | 'disputed'; at: string | null }

const STEP_EVENT: Record<StepKey, string> = {
  created: 'order.created', started: 'order.in_progress', delivered: 'order.buyer_confirmation_pending', confirmed: 'order.completed', completed: 'order.completed',
};
const STEPS: StepKey[] = ['created', 'started', 'delivered', 'confirmed', 'completed'];

/**
 * The agreement's progress. Times are the stored event times, never invented: a step without an event has no time.
 * "Buyer confirmation" and "Completed" are the same stored event (the buyer's confirmation completes the agreement).
 */
export function orderTimeline(status: OrderStatus, events: { kind: string; created_at: string }[]): { steps: TimelineStep[]; end: TimelineEnd | null } {
  const at = (kind: string) => events.filter((e) => e.kind === kind).map((e) => e.created_at).sort()[0] ?? null;
  const stopped = status === 'cancelled';
  let currentGiven = false;
  const steps = STEPS.map((key): TimelineStep => {
    const when = at(STEP_EVENT[key]);
    if (when) return { key, state: 'done', at: when };
    if (stopped) return { key, state: 'cancelled', at: null };
    if (!currentGiven && status !== 'disputed') { currentGiven = true; return { key, state: 'current', at: null }; }
    return { key, state: 'pending', at: null };
  });
  const end: TimelineEnd | null = status === 'cancelled' ? { kind: 'cancelled', at: at('order.cancelled') }
    : status === 'disputed' ? { kind: 'disputed', at: at('order.disputed') } : null;
  return { steps, end };
}

/** Unread notifications of the signed-in person, counted per conversation (messages, quotations and agreements of that conversation). */
export function unreadByConversation(
  notes: { entity_type: string | null; entity_id: string | null }[],
  quoteToEnquiry: Map<string, string>,
  orderToEnquiry: Map<string, string>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of notes) {
    if (!n.entity_id) continue;
    const e = n.entity_type === 'enquiry' ? n.entity_id : n.entity_type === 'quotation' ? quoteToEnquiry.get(n.entity_id) : n.entity_type === 'order' ? orderToEnquiry.get(n.entity_id) : undefined;
    if (e) out.set(e, (out.get(e) ?? 0) + 1);
  }
  return out;
}

/** Quotations have no stored reference number; this short form of the record id is shown so both sides can refer to one. */
export const quoteRef = (quotationId: string) => `Q-${quotationId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

/** A date-only value (YYYY-MM-DD) as a Date at midnight Malaysia time, so formatting in Asia/Kuala_Lumpur never moves it a day. */
export const mytDay = (v: string) => new Date(`${v.slice(0, 10)}T00:00:00+08:00`);

/** The Malaysian calendar day (YYYY-MM-DD) an instant falls on: the key the thread groups messages under, whatever the browser's zone. */
export const mytDayKey = (iso: string): string => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);

/** Which separator a day gets in the thread: today, yesterday or its own date. */
export function dayRelation(dayKey: string, now: Date): 'today' | 'yesterday' | 'date' {
  const today = mytDayKey(now.toISOString());
  if (dayKey === today) return 'today';
  return dayKey === mytDayKey(new Date(now.getTime() - 86_400_000).toISOString()) ? 'yesterday' : 'date';
}
