import type { Scanner } from './scanner';

/**
 * Virus scan for documents on business posts (migration 420), plus removal of the stored files of deleted posts. A document is
 * public only once it is recorded clean. Pictures and video are not scanned. Called by the scheduled rescan route.
 */
export interface PostScanPort {
  claimPostScans(limit: number): Promise<{ id: string; storage_path: string; mime_type: string; sha256: string }[]>;
  finishPostScan(id: string, result: 'clean' | 'infected' | 'failed', engine: string): Promise<void>;
  listPostPurges(limit: number): Promise<string[]>;
  completePostPurge(path: string): Promise<void>;
  downloadFromBucket(bucket: 'post-media', path: string): Promise<Blob | null>;
  deleteFromBucket(bucket: 'post-media', path: string): Promise<boolean>;
}

export async function runPostScans(port: PostScanPort, scan: Scanner, { maxItems = 5, budgetMs = 60_000, enabled = true } = {}): Promise<void> {
  const deadline = Date.now() + budgetMs;
  for (let n = 0; enabled && n < maxItems && Date.now() < deadline; n++) {
    const [job] = await port.claimPostScans(1);
    if (!job) break;
    const blob = await port.downloadFromBucket('post-media', job.storage_path);
    if (!blob) {
      await port.finishPostScan(job.id, 'failed', 'missing_object');
      continue;
    }
    const outcome = await scan(new Uint8Array(await blob.arrayBuffer()));
    if (outcome.status === 'clean' || outcome.status === 'infected') {
      await port.finishPostScan(job.id, outcome.status, outcome.engine);
    } else {
      // The scanner is down or still starting: leave it for the next run.
      await port.finishPostScan(job.id, 'failed', 'unavailable');
      break;
    }
  }
  for (const path of await port.listPostPurges(20)) {
    if (await port.deleteFromBucket('post-media', path)) await port.completePostPurge(path);
  }
}
