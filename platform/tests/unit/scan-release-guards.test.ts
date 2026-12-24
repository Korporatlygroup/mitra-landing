import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runScanQueue, type ScanJob, type ScanQueuePort } from '@/server/scan-queue';
import { scannerConfigured } from '@/server/scanner';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

const calls: string[] = [];
vi.mock('@/server/privileged', () => {
  const answers: Record<string, unknown> = { claimScans: [], claimPostScans: [], listScanPurges: [], listUnscanned: [], listUnscannedSupplierDocuments: [], listUnscannedProductMedia: [], claimMessageScans: [], listUnscannedMessageAttachments: [], listMessageAttachmentPurges: [], expireStagedMessageAttachments: 0, listPostPurges: [], claimSupportScans: [], listSupportPurges: [] };
  const names = [...Object.keys(answers), 'finishScan', 'completeScanPurge', 'finishMessageScan', 'completeMessageAttachmentPurge', 'completePostPurge', 'finishPostScan', 'finishSupportScan', 'completeSupportPurge', 'downloadFromBucket', 'deleteFromBucket', 'cleanupSourcingDocuments', 'sendSourcingReminders'];
  return Object.fromEntries(names.map((n) => [n, async () => (calls.push(n), answers[n])]));
});

beforeEach(() => void (calls.length = 0));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

async function sweep(query = '') {
  const { POST } = await import('@/app/api/v1/jobs/rescan/route');
  vi.stubEnv('CRON_SECRET', 's');
  const url = new URL(`http://x/api/v1/jobs/rescan${query}`);
  return POST(Object.assign(new Request(url, { method: 'POST', headers: { authorization: 'Bearer s' } }), { nextUrl: url }) as never);
}

describe('the new cron starts the scan sweep and nothing else', () => {
  it('sends no sourcing reminder and runs no unrelated cleanup', async () => {
    vi.stubEnv('CLAMD_HOST', '127.0.0.1');
    expect((await sweep()).status).toBe(200);
    expect(calls).toContain('claimScans');
    expect(calls).not.toContain('sendSourcingReminders');
    expect(calls).not.toContain('cleanupSourcingDocuments');
  });
  it('runs the sourcing tasks only when a caller asks', async () => {
    vi.stubEnv('CLAMD_HOST', '127.0.0.1');
    await sweep('?sourcing=1');
    expect(calls).toContain('sendSourcingReminders');
  });
  it('adds only the rescan job to the schedule', () => {
    expect(read('cf-entry.mjs')).toContain("[['notify', env.CRON_SECRET], ['rescan', env.CRON_SECRET]]");
  });
});

describe('container placement', () => {
  it.each(['wrangler.jsonc', 'wrangler.production.jsonc'])('%s keeps the scanner in Asia Pacific', (f) => {
    expect(read(f)).toContain('"constraints": { "regions": ["APAC"] }');
  });
});

describe('without a scanner', () => {
  it.each([['no binding', {}], ['switched off', { CLAMD_HOST: '127.0.0.1', MALWARE_SCANNING: 'off' }]])('claims nothing (%s)', async (_n, env) => {
    vi.stubEnv('CLAMD_HOST', '');
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    expect(scannerConfigured()).toBe(false);
    expect((await sweep()).status).toBe(200);
    expect(calls).not.toContain('claimScans');
    expect(calls).not.toContain('finishScan');
  });
});

describe('cold start', () => {
  it('no request leaves a scan to run after its response', () => {
    const files = readdirSync(join(process.cwd(), 'src'), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
    expect(files.filter((f) => /after\([^\n]*runScanQueue/.test(read(join('src', f))))).toEqual([]);
  });
  it('the sweep records a scan that takes 40 seconds', async () => {
    vi.useFakeTimers();
    const { createHash } = await import('node:crypto');
    const bytes = new Uint8Array([1]);
    const jobs: ScanJob[] = [{ kind: 'verification', id: 'a', storage_path: 'a', mime_type: 'application/pdf', sha256: createHash('sha256').update(bytes).digest('hex'), lease: 'l' }];
    const results: string[] = [];
    const port: ScanQueuePort = {
      claimScans: async () => jobs.splice(0, 1),
      finishScan: async (_j, result) => (results.push(result), true),
      listScanPurges: async () => [],
      completeScanPurge: async () => undefined,
      downloadFromBucket: async () => new Blob([bytes]),
      deleteFromBucket: async () => true,
    };
    const run = runScanQueue(port, () => new Promise((r) => setTimeout(() => r({ status: 'clean', engine: 'e' }), 40_000)));
    await vi.advanceTimersByTimeAsync(40_000);
    await run;
    expect(results).toEqual(['clean']);
  });
});
