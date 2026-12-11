/**
 * Pure helpers for the business owner pages (Home dashboard, Business details, Manage listings, My products, Team).
 * Everything here is derived from stored records passed in by the page; nothing is estimated or invented.
 */

/** Facts a page already read for one business organisation. Counts are of rows the signed-in member may see. */
export interface OwnerFacts {
  hasProfile: boolean;
  /** Registration (SSM) answered: unregistered, or registered with a number. */
  registrationDone: boolean;
  hasLocation: boolean;
  hasRepresentative: boolean;
  /** The listing draft has a headline and a description (it can be sent for review). */
  listingWritten: boolean;
  listingPublished: boolean;
  /** Products or services saved (any status except archived), or services written on the listing. */
  offers: number;
  /** The Government assistance questions were answered at least once. */
  assistanceAnswered: boolean;
  /** Buyer requests the business was invited to (any time) or replied to. */
  requestsSeen: number;
  enquiriesReceived: number;
  quotesSent: number;
  orders: number;
}

/**
 * A business is "established" once it is visible or trading: the listing is published, or customers have contacted it, or it has
 * sent a quotation or has an agreement. Until then the Home shows the short setup path instead of empty statistics.
 */
export function isEstablished(f: Pick<OwnerFacts, 'listingPublished' | 'enquiriesReceived' | 'quotesSent' | 'orders'>): boolean {
  return f.listingPublished || f.enquiriesReceived > 0 || f.quotesSent > 0 || f.orders > 0;
}

export type SetupKey = 'business' | 'listing' | 'offers' | 'customers' | 'assistance' | 'opportunities';
export interface SetupStep {
  key: SetupKey;
  done: boolean;
  href: string;
}

/** The new owner's ordered setup path. `base` is /orgs/<id>/business. The first step not done is the one to do next. */
export function setupPath(f: OwnerFacts, base: string): SetupStep[] {
  const businessDone = f.hasProfile && f.registrationDone && f.hasLocation && f.hasRepresentative;
  const firstMissing = !f.hasProfile ? 1 : !f.registrationDone ? 2 : !f.hasLocation ? 3 : 4;
  return [
    // Nothing saved yet: the three-step quick start (name, place, what you offer) is the fastest way in; afterwards the full details.
    { key: 'business', done: businessDone, href: f.hasProfile ? `${base}/onboarding?step=${firstMissing}` : `${base}/quickstart` },
    { key: 'listing', done: f.listingWritten || f.listingPublished, href: `${base}/listing` },
    { key: 'offers', done: f.offers > 0, href: `${base}/products?new=1` },
    { key: 'customers', done: f.requestsSeen > 0 || f.enquiriesReceived > 0, href: `${base}/requests` },
    { key: 'assistance', done: f.assistanceAnswered, href: '/business-help/find' },
    { key: 'opportunities', done: false, href: '/business-help' },
  ];
}

/** The index of the step to do next (first not done), or -1 when everything is done. */
export const nextStepIndex = (steps: SetupStep[]): number => steps.findIndex((s) => !s.done);

/** A median reply time from one or two replies says nothing useful; it is shown only after this many answered enquiries. */
export const MIN_REPLIES_FOR_MEDIAN = 5;
export function showMedianReply(m: { enquiries_answered: number; median_response_minutes: number | null } | null): boolean {
  return Boolean(m && m.median_response_minutes !== null && m.enquiries_answered >= MIN_REPLIES_FOR_MEDIAN);
}

/** Profile completeness: each check is a fact about saved data. Returns the percentage of checks met (0-100, rounded). */
export function completeness(checks: { ok: boolean }[]): { done: number; total: number; pct: number } {
  const total = checks.length;
  const done = checks.filter((c) => c.ok).length;
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** One publication vocabulary for the business page and its products/services, so the Manage listings table can filter both. */
export type PublicationStatus = 'draft' | 'in_review' | 'changes' | 'published' | 'unpublished' | 'suspended' | 'rejected';
export const PUBLICATION_FILTERS = ['all', 'published', 'in_review', 'draft', 'changes', 'unpublished'] as const;
export type PublicationFilter = (typeof PUBLICATION_FILTERS)[number];

/** The business listing: what is public now wins; otherwise where the latest edits are. */
export function listingPublication(live: string | null | undefined, review: string | null | undefined, liveVersion: number | null | undefined): PublicationStatus {
  if (live === 'suspended') return 'suspended';
  if (live === 'published') return review === 'pending_review' ? 'in_review' : 'published';
  if (review === 'pending_review') return 'in_review';
  if (review === 'changes_requested') return 'changes';
  if (review === 'rejected') return 'rejected';
  return (liveVersion ?? 0) > 0 ? 'unpublished' : 'draft';
}

export function productPublication(status: string): PublicationStatus {
  switch (status) {
    case 'live':
      return 'published';
    case 'in_review':
      return 'in_review';
    case 'changes_requested':
      return 'changes';
    case 'rejected':
      return 'rejected';
    default:
      return 'draft';
  }
}

/** Filter matching: "changes" also covers rejected, "unpublished" also covers suspended (both need the owner's attention). */
export function matchesFilter(s: PublicationStatus, f: PublicationFilter): boolean {
  if (f === 'all') return true;
  if (f === 'changes') return s === 'changes' || s === 'rejected';
  if (f === 'unpublished') return s === 'unpublished' || s === 'suspended';
  return s === f;
}

export const parseFilter = (v: unknown): PublicationFilter => ((PUBLICATION_FILTERS as readonly string[]).includes(String(v)) ? (v as PublicationFilter) : 'all');

export type Tone = 'neutral' | 'brand' | 'green' | 'gold' | 'red';
export const PUBLICATION_TONE: Record<PublicationStatus, Tone> = {
  draft: 'neutral',
  in_review: 'gold',
  changes: 'red',
  published: 'green',
  unpublished: 'neutral',
  suspended: 'red',
  rejected: 'red',
};

/** Price text parts for a product: "Ask for quote" when the price is hidden or missing; otherwise amount in MYR (the only stored currency). */
export function priceParts(p: { ask_for_quote: boolean; price_cents: number | null }): { kind: 'quote' } | { kind: 'price'; amount: string; currency: 'MYR' } {
  if (p.ask_for_quote || p.price_cents === null) return { kind: 'quote' };
  return { kind: 'price', amount: (p.price_cents / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), currency: 'MYR' };
}

/** Invitation state from its dates (pending invitations only are listed; an expired one can be cancelled and sent again). */
export function invitationState(expiresAt: string, now = new Date()): 'pending' | 'expired' {
  return new Date(expiresAt).getTime() < now.getTime() ? 'expired' : 'pending';
}
