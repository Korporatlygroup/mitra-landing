import type { Scanner } from './scanner';
import { RESCAN_BATCH, rescanPending, type RescanDeps, type RescanSummary, type ScanDetail } from './services/documents';

/**
 * The durable scan queue (migration 274): claim one due item, scan its stored bytes, record the result, repeat.
 * Used by the sweep (`/api/v1/jobs/rescan`, every two minutes), and, with a local clamd, by the reviewer's "scan now".
 * Leases make overlapping runs safe and bring back items whose run died. Like `services/documents`, it gets the privileged
 * module as `port` from a route or action.
 */

export type ScanKind = 'verification' | 'supplier' | 'product';
export interface ScanJob { kind: ScanKind; id: string; storage_path: string; mime_type: string; sha256: string; lease: string }

export interface ScanQueuePort {
  claimScans(limit: number): Promise<ScanJob[]>;
  finishScan(job: ScanJob, result: string, engine: string, sha256: string | null): Promise<boolean>;
  listScanPurges(limit: number): Promise<{ kind: ScanKind; id: string; storage_path: string }[]>;
  completeScanPurge(kind: ScanKind, id: string): Promise<void>;
  downloadFromBucket(bucket: 'verification-docs' | 'catalogue-media', path: string): Promise<Blob | null>;
  deleteFromBucket(bucket: 'verification-docs' | 'catalogue-media', path: string): Promise<boolean>;
}

const bucketOf = (kind: ScanKind) => (kind === 'product' ? 'catalogue-media' : 'verification-docs');

export type QueueSummary = Record<ScanKind, Omit<RescanSummary, 'remaining'>>;

export async function runScanQueue(port: ScanQueuePort, scan: Scanner, { maxItems = RESCAN_BATCH, budgetMs = 60_000, enabled = true } = {}): Promise<QueueSummary> {
  const zero = () => ({ checked: 0, clean: 0, infected: 0, waiting: 0 });
  const summary: QueueSummary = { verification: zero(), supplier: zero(), product: zero() };
  const deadline = Date.now() + budgetMs;

  // Without a scanner nothing is claimed: a claim counts an attempt, and six attempts give up and notify.
  for (let n = 0; enabled && n < maxItems && Date.now() < deadline; n++) {
    // One at a time, so a slow start never leaves claimed items waiting behind it.
    const [job] = await port.claimScans(1);
    if (!job) break;
    let scannerDown = false;
    const deps: RescanDeps = {
      list: async () => [job],
      download: async (path) => {
        const blob = await port.downloadFromBucket(bucketOf(job.kind), path);
        return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      },
      scan: async (bytes) => {
        const outcome = await scan(bytes);
        scannerDown = outcome.status === 'unavailable';
        return outcome;
      },
      setResult: (_id, status, engine, detail?: ScanDetail) =>
        port.finishScan(job, status === 'failed' ? (detail?.reason ?? 'unavailable') : status, engine, detail?.sha256 ?? null),
      // Removal of rejected objects is done below, from the database's list, so a failed delete is retried.
      remove: async () => true,
    };
    const one = await rescanPending(deps, 1);
    const total = summary[job.kind];
    total.checked += one.checked;
    total.clean += one.clean;
    total.infected += one.infected;
    total.waiting += one.waiting;
    // A scanner that is down would fail every other item too: leave them due and try again on the next run.
    if (scannerDown) break;
  }

  for (const item of await port.listScanPurges(20)) {
    if (await port.deleteFromBucket(bucketOf(item.kind), item.storage_path)) await port.completeScanPurge(item.kind, item.id);
  }
  return summary;
}
