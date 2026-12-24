import type { Scanner } from './scanner';

/**
 * Virus scan for Help & Feedback files (migration 430), and removal of files that were withdrawn, never sent or found unsafe.
 * Nobody, staff included, can open a file until it is recorded clean. Called by the scheduled rescan route.
 */
export interface SupportScanPort {
  claimSupportScans(limit: number): Promise<{ id: string; storage_path: string; sha256: string }[]>;
  finishSupportScan(id: string, result: 'clean' | 'infected' | 'failed', engine: string): Promise<void>;
  listSupportPurges(limit: number): Promise<string[]>;
  completeSupportPurge(path: string): Promise<void>;
  downloadFromBucket(bucket: 'support-files', path: string): Promise<Blob | null>;
  deleteFromBucket(bucket: 'support-files', path: string): Promise<boolean>;
}

export async function runSupportScans(port: SupportScanPort, scan: Scanner, { maxItems = 5, budgetMs = 60_000, enabled = true } = {}): Promise<void> {
  const deadline = Date.now() + budgetMs;
  for (let n = 0; enabled && n < maxItems && Date.now() < deadline; n++) {
    const [job] = await port.claimSupportScans(1);
    if (!job) break;
    const blob = await port.downloadFromBucket('support-files', job.storage_path);
    if (!blob) {
      await port.finishSupportScan(job.id, 'failed', 'missing_object');
      continue;
    }
    const outcome = await scan(new Uint8Array(await blob.arrayBuffer()));
    if (outcome.status === 'clean' || outcome.status === 'infected') await port.finishSupportScan(job.id, outcome.status, outcome.engine);
    else {
      // The scanner is down or still starting: leave it for the next run.
      await port.finishSupportScan(job.id, 'failed', 'unavailable');
      break;
    }
  }
  for (const path of await port.listSupportPurges(20)) {
    if (await port.deleteFromBucket('support-files', path)) await port.completeSupportPurge(path);
  }
}
