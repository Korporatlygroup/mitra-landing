import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { MessageScanJob } from './message-scan';
import type { ScanJob, ScanKind } from './scan-queue';

/**
 * The ONLY module allowed to read the service key or create a service-role client (enforced by a unit test).
 * It may only be imported from server actions and route handlers, after they have verified the session
 * with supabase.auth.getUser().
 *
 * Sign-in, MFA and sign-up audit events are written by database triggers; the app can only record the
 * two events the database cannot observe itself. Phase 2 adds private-bucket object access and the
 * service-only verification RPCs (see the bottom of this file).
 */

export type AuthEventAction = 'auth.logout' | 'auth.password_changed';

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('privileged client is not configured');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Records an auth event via RPC service_record_auth_event. Never throws and never blocks the user: failures are logged only. */
export async function recordAuthEvent(
  userId: string,
  action: AuthEventAction,
  details: Record<string, string | number | boolean> = {},
): Promise<void> {
  try {
    const { error } = await serviceClient().rpc('service_record_auth_event', {
      p_user: userId,
      p_action: action,
      p_details: details,
    });
    if (error) console.error('auth event not recorded', { action, code: error.code });
  } catch {
    console.error('auth event not recorded', { action });
  }
}

/**
 * Account-keyed throttle (RPC service_auth_attempt). Returns true when the attempt is allowed.
 * Fails CLOSED: any error (missing config, network, RPC failure) returns false.
 */
export async function authAttempt(key: string, max: number, windowSeconds: number): Promise<boolean> {
  try {
    const { data, error } = await serviceClient().rpc('service_auth_attempt', {
      p_key: key,
      p_max: max,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error('auth throttle unavailable', { code: error.code });
      return false;
    }
    return data === true;
  } catch {
    console.error('auth throttle unavailable');
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Verification evidence: private Storage bucket + service-only RPCs. Callers (server actions / route handlers) must
// have authorised the user first; the database re-checks membership in service_register_document.
// ---------------------------------------------------------------------------------------------------------------

export const DOCS_BUCKET = 'verification-docs';

export interface RegisterDocumentInput {
  orgId: string;
  userId: string;
  claimType: string;
  docType: string;
  displayName: string;
  mime: string;
  size: number;
  sha256: string;
  storagePath: string;
  scanStatus: 'clean' | 'pending';
  scanEngine: string | null;
}

export async function uploadObject(path: string, bytes: Uint8Array, contentType: string): Promise<{ ok: boolean }> {
  try {
    const { error } = await serviceClient().storage.from(DOCS_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (error) console.error('object upload failed', { code: error.name });
    return { ok: !error };
  } catch {
    console.error('object upload failed');
    return { ok: false };
  }
}

export async function downloadObject(path: string): Promise<Blob | null> {
  try {
    const { data, error } = await serviceClient().storage.from(DOCS_BUCKET).download(path);
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

export async function deleteObject(path: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().storage.from(DOCS_BUCKET).remove([path]);
    if (error) console.error('object delete failed', { code: error.name });
    return !error;
  } catch {
    console.error('object delete failed');
    return false;
  }
}

export async function registerDocument(i: RegisterDocumentInput): Promise<{ ok: true; id: string } | { ok: false; error: { code?: string; message?: string } }> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_document', {
      p_org: i.orgId,
      p_user: i.userId,
      p_claim_type: i.claimType,
      p_doc_type: i.docType,
      p_display_name: i.displayName,
      p_mime: i.mime,
      p_size: i.size,
      p_sha256: i.sha256,
      p_storage_path: i.storagePath,
      p_scan_status: i.scanStatus,
      p_scan_engine: i.scanEngine,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: true, id: String(data) };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function setScanResult(docId: string, status: 'clean' | 'infected' | 'failed', engine: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().rpc('service_set_scan_result', { p_doc: docId, p_status: status, p_engine: engine });
    return !error;
  } catch {
    return false;
  }
}

export async function listUnscanned(limit: number): Promise<{ id: string; storage_path: string; mime_type: string }[]> {
  try {
    const { data, error } = await serviceClient().rpc('service_list_unscanned_documents', { p_limit: limit });
    if (error) return [];
    return (data ?? []) as { id: string; storage_path: string; mime_type: string }[];
  } catch {
    return [];
  }
}

export async function recipientEmails(orgId: string): Promise<string[]> {
  try {
    const { data, error } = await serviceClient().rpc('service_org_recipient_emails', { p_org: orgId });
    if (error) return [];
    return (data ?? []) as string[];
  } catch {
    return [];
  }
}

export async function recordRejectedUpload(
  orgId: string,
  userId: string,
  claimType: string,
  reason: 'infected' | 'bad_type' | 'too_large' | 'unsafe_content' | 'empty',
  sha256: string | null,
): Promise<void> {
  try {
    const { error } = await serviceClient().rpc('service_record_rejected_upload', {
      p_org: orgId,
      p_user: userId,
      p_claim_type: claimType,
      p_reason: reason,
      p_sha256: sha256,
    });
    if (error) console.error('rejected upload not recorded', { code: error.code });
  } catch {
    console.error('rejected upload not recorded');
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Phase 5: supplier evidence (bucket verification-docs, path supplier/<org>/<supplier>/<file>) and product images
// (private bucket catalogue-media, path products/<org>/<product>/<file>). Same rules: callers (route handlers / server
// actions) authorise the user first; the database re-checks membership, approval and limits in the service_* RPCs.
// ---------------------------------------------------------------------------------------------------------------

export const MEDIA_BUCKET = 'catalogue-media';
export const COVERS_BUCKET = 'insight-covers';
export const FILES_BUCKET = 'insight-files';
export const MESSAGE_BUCKET = 'message-attachments';
export type StorageBucket = typeof DOCS_BUCKET | typeof MEDIA_BUCKET | typeof COVERS_BUCKET | typeof FILES_BUCKET | 'listing-media' | 'post-media' | 'support-files' | typeof MESSAGE_BUCKET;

export async function uploadToBucket(bucket: StorageBucket, path: string, bytes: Uint8Array, contentType: string): Promise<{ ok: boolean }> {
  try {
    const { error } = await serviceClient().storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
    if (error) console.error('object upload failed', { bucket, code: error.name });
    return { ok: !error };
  } catch {
    console.error('object upload failed', { bucket });
    return { ok: false };
  }
}

export async function downloadFromBucket(bucket: StorageBucket, path: string): Promise<Blob | null> {
  try {
    const { data, error } = await serviceClient().storage.from(bucket).download(path);
    return error || !data ? null : data;
  } catch {
    return null;
  }
}

export async function deleteFromBucket(bucket: StorageBucket, path: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().storage.from(bucket).remove([path]);
    if (error) console.error('object delete failed', { bucket, code: error.name });
    return !error;
  } catch {
    console.error('object delete failed', { bucket });
    return false;
  }
}

export async function registerSourcingDocument(input: {
  rfq: string; partner: string; user: string; name: string; mime: string; size: number; sha256: string; path: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: { code?: string; message?: string } }> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_sourcing_document', {
      p_rfq: input.rfq, p_partner: input.partner, p_user: input.user, p_name: input.name,
      p_mime: input.mime, p_size: input.size, p_sha256: input.sha256, p_path: input.path,
    });
    return error ? { ok: false, error: { code: error.code, message: error.message } } : { ok: true, id: String(data) };
  } catch { return { ok: false, error: {} }; }
}

export async function cleanupSourcingDocuments(limit: number): Promise<{ removed: number; failed: number }> {
  const { data, error } = await serviceClient().rpc('service_list_sourcing_cleanup', { p_limit: limit });
  if (error) return { removed: 0, failed: limit };
  let removed = 0; let failed = 0;
  for (const row of (data ?? []) as Array<{ storage_path: string }>) {
    const path = row.storage_path;
    if (!/^sourcing\/[0-9a-f-]{36}\.(pdf|png|jpg)$/.test(path)) { failed++; continue; }
    if (await deleteFromBucket(DOCS_BUCKET, path)) {
      const { error: doneError } = await serviceClient().rpc('service_complete_sourcing_cleanup', { p_path: path });
      if (doneError) failed++; else removed++;
    } else failed++;
  }
  return { removed, failed };
}

export async function queueSourcingCleanup(path: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().rpc('service_queue_sourcing_cleanup', { p_path: path });
    return !error;
  } catch { return false; }
}

export async function sendSourcingReminders(limit = 20): Promise<number> {
  try {
    const { data, error } = await serviceClient().rpc('service_send_sourcing_reminders', { p_limit: limit });
    return error ? 0 : Number(data ?? 0);
  } catch { return 0; }
}

type RegisterResult = { ok: true; id: string } | { ok: false; error: { code?: string; message?: string } };

export interface RegisterSupplierDocumentInput {
  orgId: string;
  userId: string;
  supplierId: string;
  docType: string;
  displayName: string;
  mime: string;
  size: number;
  sha256: string;
  storagePath: string;
  scanStatus: 'clean' | 'pending';
  scanEngine: string | null;
}

export async function registerSupplierDocument(i: RegisterSupplierDocumentInput): Promise<RegisterResult> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_supplier_document', {
      p_org: i.orgId,
      p_user: i.userId,
      p_supplier: i.supplierId,
      p_doc_type: i.docType,
      p_display_name: i.displayName,
      p_mime: i.mime,
      p_size: i.size,
      p_sha256: i.sha256,
      p_storage_path: i.storagePath,
      p_scan_status: i.scanStatus,
      p_scan_engine: i.scanEngine,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: true, id: String(data) };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function setSupplierDocumentScan(docId: string, status: 'clean' | 'infected' | 'failed', engine: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().rpc('service_set_supplier_document_scan', { p_doc: docId, p_status: status, p_engine: engine });
    return !error;
  } catch {
    return false;
  }
}

export async function listUnscannedSupplierDocuments(limit: number): Promise<{ id: string; storage_path: string; mime_type: string }[]> {
  try {
    const { data, error } = await serviceClient().rpc('service_list_unscanned_supplier_documents', { p_limit: limit });
    return error ? [] : ((data ?? []) as { id: string; storage_path: string; mime_type: string }[]);
  } catch {
    return [];
  }
}

export interface RegisterProductMediaInput {
  orgId: string;
  userId: string;
  productId: string;
  mime: string;
  size: number;
  sha256: string;
  storagePath: string;
  scanStatus: 'clean' | 'pending';
  scanEngine: string | null;
  alt: string | null;
}

export async function registerProductMedia(i: RegisterProductMediaInput): Promise<RegisterResult> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_product_media', {
      p_org: i.orgId,
      p_user: i.userId,
      p_product: i.productId,
      p_mime: i.mime,
      p_size: i.size,
      p_sha256: i.sha256,
      p_storage_path: i.storagePath,
      p_scan_status: i.scanStatus,
      p_scan_engine: i.scanEngine,
      p_alt: i.alt,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: true, id: String(data) };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function setProductMediaScan(mediaId: string, status: 'clean' | 'infected' | 'failed', engine: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().rpc('service_set_product_media_scan', { p_media: mediaId, p_status: status, p_engine: engine });
    return !error;
  } catch {
    return false;
  }
}

export async function listUnscannedProductMedia(limit: number): Promise<{ id: string; storage_path: string; mime_type: string }[]> {
  try {
    const { data, error } = await serviceClient().rpc('service_list_unscanned_product_media', { p_limit: limit });
    return error ? [] : ((data ?? []) as { id: string; storage_path: string; mime_type: string }[]);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Malware scan queue (migration 274): see server/scan-queue.ts.
// ---------------------------------------------------------------------------------------------------------------

export async function claimScans(limit: number): Promise<ScanJob[]> {
  const { data, error } = await serviceClient().rpc('service_claim_scans', { p_limit: limit });
  if (error) console.error('scan claim failed', { code: error.code });
  return (data ?? []) as ScanJob[];
}

export async function finishScan(job: ScanJob, result: string, engine: string, sha256: string | null): Promise<boolean> {
  const { data, error } = await serviceClient().rpc('service_finish_scan', {
    p_kind: job.kind, p_id: job.id, p_lease: job.lease, p_result: result, p_engine: engine, p_sha256: sha256,
  });
  if (error) console.error('scan result not recorded', { code: error.code });
  return !error && data !== 'stale';
}

export async function listScanPurges(limit: number): Promise<{ kind: ScanKind; id: string; storage_path: string }[]> {
  const { data, error } = await serviceClient().rpc('service_list_scan_purges', { p_limit: limit });
  return error ? [] : ((data ?? []) as { kind: ScanKind; id: string; storage_path: string }[]);
}

export async function completeScanPurge(kind: ScanKind, id: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_complete_scan_purge', { p_kind: kind, p_id: id });
  if (error) console.error('scan purge not recorded', { code: error.code });
}

export async function requeueScans(claimId: string | null): Promise<void> {
  const { error } = await serviceClient().rpc('service_requeue_scans', { p_claim: claimId });
  if (error) console.error('scan requeue failed', { code: error.code });
}

// ---------------------------------------------------------------------------------------------------------------
// Message attachments (migration 370): private bucket `message-attachments`, path enq/<conversation>/<id>.<ext>. The route handler
// authorises the person first (the database also re-checks membership in service_register_message_attachment); reads are short-lived
// signed links minted only after get_message_attachment_access (user session) said yes.
// ---------------------------------------------------------------------------------------------------------------

export async function registerMessageAttachment(i: {
  enquiry: string; user: string; name: string; mime: string; size: number; sha256: string; path: string;
  width: number | null; height: number | null; scanStatus: 'clean' | 'pending'; scanEngine: string | null;
}): Promise<RegisterResult> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_message_attachment', {
      p_enquiry: i.enquiry, p_user: i.user, p_name: i.name, p_mime: i.mime, p_size: i.size, p_sha256: i.sha256, p_path: i.path,
      p_width: i.width, p_height: i.height, p_scan_status: i.scanStatus, p_scan_engine: i.scanEngine,
    });
    return error ? { ok: false, error: { code: error.code, message: error.message } } : { ok: true, id: String(data) };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function recordRejectedMessageUpload(enquiry: string, user: string, reason: string, sha256: string | null): Promise<void> {
  try {
    const { error } = await serviceClient().rpc('service_record_rejected_message_upload', { p_enquiry: enquiry, p_user: user, p_reason: reason, p_sha256: sha256 });
    if (error) console.error('rejected attachment not recorded', { code: error.code });
  } catch {
    console.error('rejected attachment not recorded');
  }
}


export async function claimMessageScans(limit: number): Promise<MessageScanJob[]> {
  const { data, error } = await serviceClient().rpc('service_claim_message_scans', { p_limit: limit });
  if (error) console.error('message scan claim failed', { code: error.code });
  return (data ?? []) as MessageScanJob[];
}

export async function finishMessageScan(job: MessageScanJob, result: string, engine: string, sha256: string | null): Promise<boolean> {
  const { data, error } = await serviceClient().rpc('service_finish_message_scan', {
    p_id: job.id, p_lease: job.lease, p_result: result, p_engine: engine, p_sha256: sha256,
  });
  if (error) console.error('message scan result not recorded', { code: error.code });
  return !error && data !== 'stale';
}

export async function listUnscannedMessageAttachments(limit: number): Promise<{ id: string; storage_path: string; mime_type: string }[]> {
  const { data, error } = await serviceClient().rpc('service_list_unscanned_message_attachments', { p_limit: limit });
  return error ? [] : ((data ?? []) as { id: string; storage_path: string; mime_type: string }[]);
}

export async function expireStagedMessageAttachments(): Promise<number> {
  const { data, error } = await serviceClient().rpc('service_expire_staged_message_attachments');
  return error ? 0 : Number(data ?? 0);
}

export async function listMessageAttachmentPurges(limit: number): Promise<string[]> {
  const { data, error } = await serviceClient().rpc('service_list_message_attachment_purges', { p_limit: limit });
  return error ? [] : ((data ?? []) as { storage_path: string }[]).map((r) => r.storage_path);
}

export async function completeMessageAttachmentPurge(path: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_complete_message_attachment_purge', { p_path: path });
  if (error) console.error('attachment purge not recorded', { code: error.code });
}

/** A link that stops working after `seconds` (the caller has already checked that this person may open the file). `downloadAs` makes the browser save it under that name. */
export async function signedObjectUrl(bucket: StorageBucket, path: string, seconds: number, downloadAs?: string): Promise<string | null> {
  try {
    const { data, error } = await serviceClient().storage.from(bucket).createSignedUrl(path, seconds, downloadAs ? { download: downloadAs } : undefined);
    return error || !data?.signedUrl ? null : data.signedUrl;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Phase 7: government-assistance monitoring worker. Only the audited worker RPCs can be called through this.
// ---------------------------------------------------------------------------------------------------------------

const GOV_WORKER_RPCS = [
  'news_digest_items',
  'email_recipient',
  'gov_enqueue_due_jobs', 'gov_claim_jobs', 'gov_job_source', 'gov_complete_job', 'gov_fail_job', 'gov_submit_candidate', 'gov_mark_missing',
  'gov_enqueue_reminders', 'gov_dispatch_outbox', 'gov_mark_email',
  'gov_last_validators', 'gov_record_page', 'gov_mark_unchanged',
  'news_digest_candidates', 'news_digest_posts', 'news_digest_claim', 'news_digest_release',
] as const;

const NOTIFY_EMAIL_RPCS = ['claim_notification_emails', 'mark_notification_email'] as const;

/** Delivery job for transactional notification email: only the two service-role queue functions can be called through this. */
export async function notifyEmailRpc(
  name: (typeof NOTIFY_EMAIL_RPCS)[number],
  args: Record<string, unknown> = {},
): Promise<{ data: unknown; error: { code?: string; message: string } | null }> {
  if (!NOTIFY_EMAIL_RPCS.includes(name)) return { data: null, error: { message: 'rpc_not_allowed' } };
  try {
    const { data, error } = await serviceClient().rpc(name, args);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  } catch {
    return { data: null, error: { message: 'worker_unavailable' } };
  }
}

export async function govWorkerRpc(
  name: (typeof GOV_WORKER_RPCS)[number],
  args: Record<string, unknown> = {},
): Promise<{ data: unknown; error: { code?: string; message: string } | null }> {
  if (!GOV_WORKER_RPCS.includes(name)) return { data: null, error: { message: 'rpc_not_allowed' } };
  try {
    const { data, error } = await serviceClient().rpc(name, args);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  } catch {
    return { data: null, error: { message: 'worker_unavailable' } };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Help & Feedback (migration 430): private bucket `support-files`, path support/<user>/<id>.<ext>, and the email queue.
// ---------------------------------------------------------------------------------------------------------------

export const SUPPORT_BUCKET = 'support-files';

export async function registerSupportFile(i: { userId: string; kind: string; mime: string; size: number; sha256: string; storagePath: string; fileName: string }): Promise<
  { ok: true; id: string } | { ok: false; error: { code?: string; message?: string } }
> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_support_file', {
      p_user: i.userId, p_kind: i.kind, p_mime: i.mime, p_size: i.size, p_sha256: i.sha256, p_storage_path: i.storagePath, p_file_name: i.fileName,
    });
    return error ? { ok: false, error: { code: error.code, message: error.message } } : { ok: true, id: data as string };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function claimSupportScans(limit: number): Promise<{ id: string; storage_path: string; sha256: string }[]> {
  const { data, error } = await serviceClient().rpc('service_claim_support_scans', { p_limit: limit });
  return error ? [] : ((data ?? []) as { id: string; storage_path: string; sha256: string }[]);
}

export async function finishSupportScan(id: string, result: 'clean' | 'infected' | 'failed', engine: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_finish_support_scan', { p_id: id, p_result: result, p_engine: engine });
  if (error) console.error('support scan not recorded', { code: error.code });
}

export async function listSupportPurges(limit: number): Promise<string[]> {
  const { data, error } = await serviceClient().rpc('service_list_support_purges', { p_limit: limit });
  return error ? [] : ((data ?? []) as string[]);
}

export async function completeSupportPurge(path: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_complete_support_purge', { p_path: path });
  if (error) console.error('support purge not recorded', { code: error.code });
}

const SUPPORT_EMAIL_RPCS = ['service_claim_support_emails', 'service_mark_support_email', 'service_support_email_event'] as const;
/** The support email job and the provider's delivery reports: only these three queue functions can be called through this. */
export async function supportEmailRpc(name: (typeof SUPPORT_EMAIL_RPCS)[number], args: Record<string, unknown> = {}): Promise<{ data: unknown; error: { message: string } | null }> {
  if (!SUPPORT_EMAIL_RPCS.includes(name)) return { data: null, error: { message: 'rpc_not_allowed' } };
  try {
    const { data, error } = await serviceClient().rpc(name, args);
    return { data, error: error ? { message: error.message } : null };
  } catch {
    return { data: null, error: { message: 'unavailable' } };
  }
}

const EMAIL_RPCS = ['email_unsubscribe', 'email_suppress'] as const;
/** The unsubscribe page and the provider's bounce reports: nobody is signed in, so the service role calls exactly these two. */
export async function emailRpc(name: (typeof EMAIL_RPCS)[number], args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> {
  if (!EMAIL_RPCS.includes(name)) return { data: null, error: { message: 'rpc_not_allowed' } };
  try {
    const { data, error } = await serviceClient().rpc(name, args);
    return { data, error: error ? { message: error.message } : null };
  } catch {
    return { data: null, error: { message: 'unavailable' } };
  }
}

const STATS_RPCS = ['stats_record'] as const;
/** Anonymous article counters: the visitor has no session, so the service role calls exactly this one. */
export async function statsRpc(name: (typeof STATS_RPCS)[number], args: Record<string, unknown>): Promise<{ ok: boolean }> {
  if (!STATS_RPCS.includes(name)) return { ok: false };
  try {
    const { error } = await serviceClient().rpc(name, args);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

const OPPORTUNITY_RPCS = ['opportunity_audience', 'opportunity_pending', 'opportunity_record'] as const;
/**
 * Facts about registered businesses for server-side matching, and the in-app notices that follow. The caller must already have
 * checked who is asking (the preview requires the content permission; announcements run after publishing or from the cron job).
 */
export async function opportunityRpc<T>(name: (typeof OPPORTUNITY_RPCS)[number], args: Record<string, unknown> = {}): Promise<T | null> {
  if (!OPPORTUNITY_RPCS.includes(name)) return null;
  const { data, error } = await serviceClient().rpc(name, args);
  if (error) {
    console.error('opportunity call failed', { name, code: error.code });
    return null;
  }
  return data as T;
}

/** Turns due "remind me" marks into in-app notices. Returns how many were made. */
export async function newsRemindersRpc(): Promise<number> {
  const { data, error } = await serviceClient().rpc('news_send_reminders');
  if (error) {
    console.error('news reminders failed', { code: error.code });
    return 0;
  }
  return Number(data) || 0;
}

const INTEREST_RPCS = ['service_submit_interest'] as const;
/** "Express interest" from the public site: the visitor has no session, so the service role calls exactly this one. */
export async function interestRpc(name: (typeof INTEREST_RPCS)[number], args: Record<string, unknown>): Promise<{ error: { code?: string; message: string } | null }> {
  if (!INTEREST_RPCS.includes(name)) return { error: { message: 'rpc_not_allowed' } };
  try {
    const { error } = await serviceClient().rpc(name, args);
    return { error: error ? { code: error.code, message: error.message } : null };
  } catch {
    return { error: { message: 'unavailable' } };
  }
}

// ------------------------------------------------------------------------------------------------ business logo and cover image
export const LISTING_BUCKET = 'listing-media';

/** Registers a validated, scanned image as the listing's waiting draft (the database checks the person's permission again). */
export async function registerListingMedia(i: { orgId: string; userId: string; kind: string; mime: string; size: number; sha256: string; storagePath: string }): Promise<
  { ok: true; id: string; replacedPath: string | null } | { ok: false; error: { code?: string; message?: string } }
> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_listing_media', {
      p_org: i.orgId, p_user: i.userId, p_kind: i.kind, p_mime: i.mime, p_size: i.size, p_sha256: i.sha256, p_storage_path: i.storagePath,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    const r = data as { id: string; replaced_path: string | null };
    return { ok: true, id: r.id, replacedPath: r.replaced_path };
  } catch {
    return { ok: false, error: {} };
  }
}

/** Registers a validated, scanned photo of a business product, service or recent work (the database checks the person's permission again). */
export async function registerBizProductMedia(i: { orgId: string; userId: string; productId: string; mime: string; size: number; sha256: string; storagePath: string; alt: string | null }): Promise<
  { ok: true; id: string; version: number; status: string } | { ok: false; error: { code?: string; message?: string } }
> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_biz_product_media', {
      p_org: i.orgId, p_user: i.userId, p_product: i.productId, p_mime: i.mime, p_size: i.size, p_sha256: i.sha256, p_storage_path: i.storagePath, p_alt: i.alt,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    const r = data as { id: string; version: number; status: string };
    return { ok: true, id: r.id, version: r.version, status: r.status };
  } catch {
    return { ok: false, error: {} };
  }
}

/** Registers a validated, scanned personal profile picture (private to its owner). Returns the replaced file so it can be deleted. */
export async function registerUserAvatar(i: { userId: string; mime: string; storagePath: string }): Promise<
  { ok: true; replacedPath: string | null } | { ok: false; error: { code?: string; message?: string } }
> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_user_avatar', { p_user: i.userId, p_mime: i.mime, p_storage_path: i.storagePath });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: true, replacedPath: (data as { replaced_path: string | null }).replaced_path };
  } catch {
    return { ok: false, error: {} };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Business posts (migration 410): private bucket `post-media`, path posts/<org>/<id>.<ext>.
// ---------------------------------------------------------------------------------------------------------------

export const POST_BUCKET = 'post-media';

export async function registerPostMedia(i: { orgId: string; userId: string; postId: string; kind: string; mime: string; size: number; sha256: string; storagePath: string; fileName: string }): Promise<
  { ok: true; id: string } | { ok: false; error: { code?: string; message?: string } }
> {
  try {
    const { data, error } = await serviceClient().rpc('service_register_post_media', {
      p_org: i.orgId, p_user: i.userId, p_post: i.postId, p_kind: i.kind, p_mime: i.mime, p_size: i.size, p_sha256: i.sha256,
      p_storage_path: i.storagePath, p_file_name: i.fileName,
    });
    if (error) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: true, id: (data as { id: string }).id };
  } catch {
    return { ok: false, error: {} };
  }
}

export async function claimPostScans(limit: number): Promise<{ id: string; storage_path: string; mime_type: string; sha256: string }[]> {
  const { data, error } = await serviceClient().rpc('service_claim_post_scans', { p_limit: limit });
  return error ? [] : ((data ?? []) as { id: string; storage_path: string; mime_type: string; sha256: string }[]);
}

export async function finishPostScan(id: string, result: 'clean' | 'infected' | 'failed', engine: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_finish_post_scan', { p_id: id, p_result: result, p_engine: engine });
  if (error) console.error('post scan not recorded', { code: error.code });
}

export async function listPostPurges(limit: number): Promise<string[]> {
  const { data, error } = await serviceClient().rpc('service_list_post_purges', { p_limit: limit });
  return error ? [] : ((data ?? []) as string[]);
}

export async function completePostPurge(path: string): Promise<void> {
  const { error } = await serviceClient().rpc('service_complete_post_purge', { p_path: path });
  if (error) console.error('post purge not recorded', { code: error.code });
}

const PAYMENT_RPCS = ['service_payment_callback', 'service_payment_set_bill', 'service_payment_fail'] as const;
/**
 * Billplz payments (three whitelisted RPCs, service role only). service_payment_callback is called ONLY by the callback route
 * after the X Signature was verified; it is the single place a paid membership is written.
 */
export async function paymentRpc(name: (typeof PAYMENT_RPCS)[number], args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> {
  if (!PAYMENT_RPCS.includes(name)) return { data: null, error: { message: 'rpc_not_allowed' } };
  try {
    const { data, error } = await serviceClient().rpc(name, args);
    return { data, error: error ? { message: error.message } : null };
  } catch {
    return { data: null, error: { message: 'unavailable' } };
  }
}
