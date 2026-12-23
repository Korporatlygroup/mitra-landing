/** Plain-language helpers for administration screens: codes, slugs and ids never reach the reader as they are stored. */

/** "verification.info_requested" becomes "Verification info requested" (fallback for codes that have no translated label). */
export function humanizeCode(code: string): string {
  const s = code.replace(/[._:-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : code;
}

export type AuditOutcome = 'ok' | 'attention' | 'decided';

/** Outcome shown beside an audit event, derived from the event code (nothing is stored for it). */
export function auditOutcome(action: string): AuditOutcome {
  if (/(rejected|suspended|stuck|disputed|withdrawn|unpublished|revoked|removed|deleted|unenrolled)$/.test(action)) return 'attention';
  if (/(approved|decided|moderated|resolved|committed|published|reinstated)$/.test(action)) return 'decided';
  return 'ok';
}
