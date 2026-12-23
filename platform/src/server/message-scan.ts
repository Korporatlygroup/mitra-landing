import type { Scanner } from './scanner';
import { RESCAN_BATCH, rescanPending, type RescanDeps, type RescanSummary, type ScanDetail } from './services/documents';

/**
 * The scan sweep for message attachments (migration 370). Same shape as `scan-queue.ts` (claim one due file, scan its stored bytes, record the
 * result), with its own claim/finish functions so the shared queue is untouched. Also clears the private bucket: files that were taken back,
 * blocked, never sent within a day, or whose conversation was erased. Called by the scheduled rescan route, with the privileged module as `port`.
 */

export interface MessageScanPort {
  claimMessageScans(limit: number): Promise<MessageScanJob[]>;
  finishMessageScan(job: MessageScanJob, result: string, engine: string, sha256: string | null): Promise<boolean>;
  expireStagedMessageAttachments(): Promise<number>;
  listMessageAttachmentPurges(limit: number): Promise<string[]>;
  completeMessageAttachmentPurge(path: string): Promise<void>;
  downloadFromBucket(bucket: 'message-attachments', path: string): Promise<Blob | null>;
  deleteFromBucket(bucket: 'message-attachments', path: string): Promise<boolean>;
}

/** A file claimed for scanning (the lease proves this sweep holds it). */
export interface MessageScanJob { id: string; storage_path: string; mime_type: string; sha256: string; lease: string }

const BUCKET = 'message-attachments' as const;

export type MessageScanSummary = Omit<RescanSummary, 'remaining'> & { purged: number };

export async function runMessageScans(port: MessageScanPort, scan: Scanner, { maxItems = RESCAN_BATCH, budgetMs = 60_000, enabled = true } = {}): Promise<MessageScanSummary> {
  const summary: MessageScanSummary = { checked: 0, clean: 0, infected: 0, waiting: 0, purged: 0 };
  const deadline = Date.now() + budgetMs;

  for (let n = 0; enabled && n < maxItems && Date.now() < deadline; n++) {
    const [job] = await port.claimMessageScans(1);
    if (!job) break;
    let scannerDown = false;
    const deps: RescanDeps = {
      list: async () => [{ id: job.id, storage_path: job.storage_path, mime_type: job.mime_type, sha256: job.sha256 }],
      download: async (path) => {
        const blob = await port.downloadFromBucket(BUCKET, path);
        return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      },
      scan: async (bytes) => {
        const outcome = await scan(bytes);
        scannerDown = outcome.status === 'unavailable';
        return outcome;
      },
      setResult: (_id, status, engine, detail?: ScanDetail) =>
        port.finishMessageScan(job, status === 'failed' ? (detail?.reason ?? 'unavailable') : status, engine, detail?.sha256 ?? null),
      // The object of a blocked file is removed below, from the database's list, so a failed delete is tried again.
      remove: async () => true,
    };
    const one = await rescanPending(deps, 1);
    summary.checked += one.checked;
    summary.clean += one.clean;
    summary.infected += one.infected;
    summary.waiting += one.waiting;
    if (scannerDown) break;
  }

  await port.expireStagedMessageAttachments();
  for (const path of await port.listMessageAttachmentPurges(20)) {
    if (await port.deleteFromBucket(BUCKET, path)) {
      await port.completeMessageAttachmentPurge(path);
      summary.purged++;
    }
  }
  return summary;
}
