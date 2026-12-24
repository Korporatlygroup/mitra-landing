import type { NotificationRow } from '@/server/services/verification';

export const KNOWN_KINDS = new Set([
  'verification_approved',
  'verification_rejected',
  'verification_info_requested',
  'verification_file_rejected',
  'verification_file_replace',
  'verification_scan_delayed',
  'verification_scan_stuck',
  'supplier_file_rejected',
  'supplier_file_replace',
  'supplier_scan_delayed',
  'product_file_rejected',
  'product_file_replace',
  'product_scan_delayed',
  'listing_approved',
  'listing_rejected',
  'listing_changes_requested',
  'listing_suspended',
  'listing_reinstated',
  'request_invited',
  'request_interested',
  'request_question',
  'request_declined',
  'request_removed',
  'enquiry_opened',
  'sourcing_rfq_received',
  'sourcing_partner_response',
  'sourcing_message',
  'sourcing_quote_received',
  'sourcing_selected',
  'sourcing_counter',
  'sourcing_counter_response',
  'sourcing_sample_requested',
  'sourcing_document_uploaded',
  'sourcing_quote_reminder',
  'join_requested',
  'duplicate_flagged',
  'quote_sent',
  'quote_revision_requested',
  'quote_accepted',
  'quote_declined',
  'quote_withdrawn',
  'order_created',
  'order_in_progress',
  'order_buyer_confirmation_pending',
  'order_completed',
  'order_cancelled',
  'order_disputed',
  'news_reminder',
  'news_match',
  'enquiry_message',
  'referral_proposed',
  'referral_consented',
  'referral_accepted',
  'post_commented',
  'post_replied',
  'post_liked',
  'business_followed',
  'support_new',
  'support_user_reply',
  'support_reply',
  'support_status',
]);

export const GOV_CATEGORIES = new Set(['new_match', 'opens', 'deadline', 'rule_change', 'unavailable', 'reminder', 'recheck']);

/** Locale-less path a notification points at (null when there is nothing to open). */
export function notificationTarget(n: NotificationRow): string | null {
  if (n.entity_type === 'business_post' && n.entity_id) return `/posts/${n.entity_id}`;
  if (n.entity_type === 'business_follow' && n.org_id) return `/orgs/${n.org_id}/business/posts`;
  if (n.entity_type === 'support_ticket' && n.entity_id) return `${n.kind === 'support.new' || n.kind === 'support.user_reply' ? '/admin/support' : '/support/tickets'}/${n.entity_id}`;
  if (n.entity_type === 'gov_programme') return '/business-help/saved';
  if (n.entity_type === 'news_post' && n.entity_id) return `/news/${n.entity_id}`;
  if (n.entity_type === 'verification_claim' && n.org_id) return `/orgs/${n.org_id}/business/verification`;
  if (n.entity_type === 'supplier_document' && n.org_id) return `/orgs/${n.org_id}/partner`;
  if (n.entity_type === 'product_media' && n.org_id) return `/orgs/${n.org_id}/partner/products`;
  if (n.entity_type === 'organisation' && n.kind === 'verification.scan_stuck') return '/admin/verification';
  if (n.entity_type === 'listing' && n.org_id) return `/orgs/${n.org_id}/business/listing`;
  if (n.entity_type === 'org_join_request' && n.org_id) return `/orgs/${n.org_id}/members`;
  if (n.entity_type === 'organisation' && n.kind === 'duplicate.flagged') return '/admin/duplicates';
  if (n.entity_type === 'buyer_request' && n.entity_id) {
    return n.kind === 'request.invited' && n.org_id ? `/orgs/${n.org_id}/business/requests/${n.entity_id}` : `/requests/${n.entity_id}`;
  }
  if (n.entity_type === 'order' && n.entity_id) return `/orders/${n.entity_id}`;
  if (n.entity_type === 'quotation' && n.entity_id) return `/enquiries/quotation/${n.entity_id}`;
  if (n.entity_type === 'enquiry' && n.entity_id) return `/enquiries/${n.entity_id}`;
  if (n.entity_type === 'sourcing_rfq' && n.entity_id && n.org_id) return `/sourcing/${n.entity_id}?partner=${n.org_id}`;
  if (n.entity_type === 'sourcing_request' && n.entity_id) {
    // Product requests from the catalogue: the partner answers in its own workspace, the buyer follows up in Catalogue requests.
    const toPartner = ['sourcing.received', 'sourcing.reply', 'sourcing.withdrawn'].includes(n.kind);
    if (toPartner) return n.org_id ? `/orgs/${n.org_id}/partner/requests/${n.entity_id}` : null;
    return `/catalogue/requests/${n.entity_id}`;
  }
  // A referral is handled inside the conversations list (there is no page per referral).
  if (n.entity_type === 'referral') return '/enquiries';
  return null;
}

/** Message key (relative to the full tree) that describes a notification. */
export function notificationLabelKey(kind: string): string {
  const key = kind.replace(/\./g, '_');
  const govCat = kind.startsWith('gov.') ? kind.slice(4) : null;
  if (govCat && GOV_CATEGORIES.has(govCat)) return `gov.notif.${govCat}`;
  return `notifications.kinds.${KNOWN_KINDS.has(key) ? key : 'other'}`;
}

export type NotificationTone = 'quote' | 'message' | 'request' | 'order' | 'opportunity' | 'review' | 'team' | 'sourcing' | 'other';

/** Broad kind of a notification, for its icon and colour on the notifications page. */
export function notificationTone(kind: string): NotificationTone {
  const k = kind.replace(/\./g, '_');
  if (k.startsWith('post_') || k.startsWith('support_')) return 'message';
  if (k.startsWith('business_')) return 'team';
  if (k.startsWith('quote_')) return 'quote';
  if (k.startsWith('enquiry_') || k.startsWith('referral_')) return 'message';
  if (k.startsWith('request_')) return 'request';
  if (k.startsWith('order_')) return 'order';
  if (k.startsWith('gov_') || k.startsWith('news_')) return 'opportunity';
  if (k.startsWith('verification_') || k.startsWith('listing_') || k.startsWith('duplicate_') || k.startsWith('supplier_') || k.startsWith('product_')) return 'review';
  if (k.startsWith('join_')) return 'team';
  if (k.startsWith('sourcing_')) return 'sourcing';
  return 'other';
}

/** Message key for "what to do next" (uiNav.notif.do.*); every known kind has its own, anything else gets the generic one. */
export function notificationActionKey(kind: string): string {
  const key = kind.replace(/\./g, '_');
  const govCat = kind.startsWith('gov.') ? kind.slice(4) : null;
  if (govCat && GOV_CATEGORIES.has(govCat)) return `uiNav.notif.do.gov_${govCat}`;
  return `uiNav.notif.do.${KNOWN_KINDS.has(key) ? key : 'other'}`;
}
