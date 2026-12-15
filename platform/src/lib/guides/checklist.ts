/**
 * The one Getting Started checklist for a business, shown on Home and on the business page. Every status is derived from stored
 * records; nothing is ticked because a page was visited. Pure: the server query lives in server/services/checklist.ts.
 */

export type ChecklistStatus = 'not_started' | 'in_progress' | 'completed' | 'pending_review' | 'changes_required' | 'locked';
export type ChecklistKey =
  | 'name' | 'basics' | 'page' | 'publish'
  | 'product' | 'registration' | 'representative' | 'verification' | 'assistance' | 'opportunities' | 'team';
export type ChecklistNote = 'askOwner' | 'updateWaiting' | 'liveStays' | 'afterPublish';

export interface ChecklistFacts {
  profile: { registration_status: string; ssm_number: string | null; state: string | null; region: string | null } | null;
  listing: {
    live_status: string;
    review_status: string;
    live_version: number;
    draft: { headline?: string | null; description?: string | null; services?: unknown[] | null } | null;
  } | null;
  /** Statuses of the saved products and services (archived ones are not included). */
  products: string[];
  representativeName: string | null;
  claims: string[];
  assistanceVersion: number;
  /** Buyer requests the business was invited to plus enquiries received. */
  customerContacts: number;
  activeMembers: number;
  pendingInvitations: number;
}

export interface ChecklistItem {
  key: ChecklistKey;
  status: ChecklistStatus;
  /** Where to act, or null when there is nothing this person can do now. */
  href: string | null;
  note?: ChecklistNote;
}

export interface Checklist {
  required: ChecklistItem[];
  optional: ChecklistItem[];
  /** Progress counts required steps only. */
  done: number;
  total: number;
  complete: boolean;
  needsChanges: boolean;
}

function publishState(l: ChecklistFacts['listing']): { status: ChecklistStatus; note?: ChecklistNote } {
  if (!l) return { status: 'not_started' };
  if (l.live_status === 'suspended') return { status: 'changes_required' };
  const published = l.live_status === 'published';
  if (l.review_status === 'changes_requested' || l.review_status === 'rejected') return { status: 'changes_required', ...(published ? { note: 'liveStays' as const } : {}) };
  if (published) return { status: 'completed', ...(l.review_status === 'pending_review' ? { note: 'updateWaiting' as const } : {}) };
  if (l.review_status === 'pending_review') return { status: 'pending_review' };
  return { status: l.live_version > 0 ? 'in_progress' : 'not_started' };
}

function productState(statuses: string[]): ChecklistStatus {
  if (statuses.includes('live')) return 'completed';
  if (statuses.includes('changes_requested') || statuses.includes('rejected')) return 'changes_required';
  if (statuses.includes('in_review')) return 'pending_review';
  return statuses.length ? 'in_progress' : 'not_started';
}

function claimState(statuses: string[]): ChecklistStatus {
  if (statuses.some((s) => s === 'needs_info' || s === 'rejected' || s === 'stale')) return 'changes_required';
  if (statuses.some((s) => s === 'submitted' || s === 'in_review')) return 'pending_review';
  if (statuses.includes('approved')) return 'completed';
  return statuses.includes('draft') ? 'in_progress' : 'not_started';
}

/** Null for people who cannot change anything (viewers): they get no checklist. `base` is /orgs/<id>/business. */
export function businessChecklist(f: ChecklistFacts, perms: ReadonlySet<string>, base: string, orgId: string): Checklist | null {
  if (!perms.has('business:edit')) return null;
  const canPublish = perms.has('listing:publish');
  const p = f.profile;
  const hasPlace = Boolean(p?.state || p?.region);
  const draft = f.listing?.draft;
  const services = draft?.services?.length ?? 0;
  const headline = draft?.headline?.trim() ?? '';
  const description = draft?.description?.trim() ?? '';
  const published = f.listing?.live_status === 'published';
  const pageStatus: ChecklistStatus =
    published || (headline.length >= 10 && description.length >= 30 && services > 0) ? 'completed' : headline || description || services ? 'in_progress' : 'not_started';
  // The quick start's last step sends the page for review, so only someone who may do that is taken there.
  const pageHref = !p ? `${base}/quickstart` : pageStatus === 'not_started' && hasPlace && canPublish ? `${base}/quickstart?step=3` : `${base}/listing`;
  const publish = publishState(f.listing);

  const open = (key: ChecklistKey, status: ChecklistStatus, href: string): ChecklistItem => ({ key, status, href: status === 'completed' ? null : href });
  const required: ChecklistItem[] = [
    { key: 'name', status: 'completed', href: null },
    open('basics', !p ? 'not_started' : hasPlace ? 'completed' : 'in_progress', p ? `${base}/quickstart?step=2` : `${base}/quickstart`),
    open('page', pageStatus, pageHref),
    canPublish
      ? { key: 'publish', ...publish, href: publish.status === 'completed' ? null : `${base}/listing` }
      : { key: 'publish', status: publish.status, href: null, ...(publish.status === 'completed' ? {} : { note: 'askOwner' as const }) },
  ];

  const optional: ChecklistItem[] = [open('product', productState(f.products), `${base}/products${f.products.length ? '' : '?new=1'}`)];
  if (p?.registration_status === 'registered') optional.push(open('registration', p.ssm_number ? 'completed' : 'not_started', `${base}/onboarding?step=2`));
  optional.push(open('representative', f.representativeName ? 'completed' : 'not_started', `${base}/onboarding?step=4`));
  if (perms.has('verification:submit')) optional.push(open('verification', claimState(f.claims), `${base}/verification`));
  if (perms.has('assist:manage')) optional.push(open('assistance', f.assistanceVersion >= 1 ? 'completed' : 'not_started', '/business-help/find'));
  if (perms.has('request:respond')) {
    optional.push(
      published || f.customerContacts > 0
        ? open('opportunities', f.customerContacts > 0 ? 'completed' : 'not_started', `${base}/requests`)
        : { key: 'opportunities', status: 'locked', href: null, note: 'afterPublish' },
    );
  }
  if (perms.has('member:invite')) {
    optional.push(open('team', f.activeMembers > 1 ? 'completed' : f.pendingInvitations > 0 ? 'in_progress' : 'not_started', `/orgs/${orgId}/members`));
  }

  const done = required.filter((i) => i.status === 'completed').length;
  const needsChanges = [...required, ...optional].some((i) => i.status === 'changes_required');
  return { required, optional, done, total: required.length, complete: done === required.length && !needsChanges, needsChanges };
}
