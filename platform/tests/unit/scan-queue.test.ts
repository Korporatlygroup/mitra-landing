import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { needsReplacement, scanLabelKey } from '@/lib/scan-status';
import { instreamFrames, parseClamdReply, parseVersion } from '@/server/clamd-protocol';
import { runScanQueue, type ScanJob, type ScanQueuePort } from '@/server/scan-queue';
import type { ScanOutcome } from '@/server/scanner';

const BYTES = new Uint8Array([1, 2, 3]);
const SHA = createHash('sha256').update(BYTES).digest('hex');

describe('clamd protocol', () => {
  it('treats files clamd could not look inside as unscannable, never clean', () => {
    expect(parseClamdReply('stream: Heuristics.Encrypted.PDF FOUND\0')).toMatchObject({ status: 'unscannable', reason: 'encrypted' });
    expect(parseClamdReply('stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND\0')).toMatchObject({ status: 'unscannable', reason: 'limits' });
    expect(parseClamdReply('stream: Win.Test.EICAR_HDB-1 FOUND\0')).toMatchObject({ status: 'infected' });
    expect(parseClamdReply('INSTREAM size limit exceeded. ERROR\0')).toMatchObject({ status: 'unavailable' });
    expect(parseClamdReply('')).toMatchObject({ status: 'unavailable' });
  });
  it('reads the signature date from VERSION and refuses a reply without one', () => {
    expect(parseVersion('ClamAV 1.5.5/28210/Sun Dec 13 06:26:32 2026\0')).toEqual({ engine: 'clamd 1.5.5/28210', signaturesAt: new Date('2026-12-13T06:26:32Z') });
    expect(parseVersion('ClamAV 1.5.5\0')).toBeNull();
  });
  it('frames INSTREAM with length prefixes and an end marker', () => {
    const frames = [...instreamFrames(new Uint8Array(5), 4)].map((f) => f.length);
    expect(frames).toEqual([10, 4, 4, 4, 1, 4]);
  });
});

describe('scan labels', () => {
  it('derives running, replacement and waiting states', () => {
    const now = Date.parse('2026-12-15T00:00:00Z');
    expect(scanLabelKey({ scan_status: 'pending' }, now)).toBe('scanPending');
    expect(scanLabelKey({ scan_status: 'pending', scan_lease_until: '2026-12-15T00:01:00Z' }, now)).toBe('scanRunning');
    expect(scanLabelKey({ scan_status: 'pending', scan_lease_until: '2026-12-14T23:00:00Z' }, now)).toBe('scanPending');
    expect(scanLabelKey({ scan_status: 'failed', scan_reason: 'encrypted' }, now)).toBe('scanEncrypted');
    expect(needsReplacement({ scan_status: 'failed', scan_reason: 'limits' })).toBe(true);
    expect(needsReplacement({ scan_status: 'failed', scan_reason: 'unavailable' })).toBe(false);
  });
});

describe('runScanQueue', () => {
  function port(jobs: ScanJob[]) {
    const finished: [string, string, string | null][] = [];
    const deleted: string[] = [];
    const queue = [...jobs];
    let purges = [{ kind: 'verification' as const, id: 'x', storage_path: 'gone' }];
    const p: ScanQueuePort = {
      claimScans: async () => queue.splice(0, 1),
      finishScan: async (job, result, _engine, sha) => (finished.push([job.id, result, sha]), true),
      listScanPurges: async () => purges,
      completeScanPurge: async () => void (purges = []),
      downloadFromBucket: async () => new Blob([BYTES]),
      deleteFromBucket: async (_b, path) => (deleted.push(path), true),
    };
    return { p, finished, deleted, left: () => queue.length };
  }
  const job = (id: string, sha256 = SHA): ScanJob => ({ kind: 'verification', id, storage_path: id, mime_type: 'application/pdf', sha256, lease: `lease-${id}` });
  const answers = (o: ScanOutcome) => async () => o;

  it('records a clean result with the hash of the scanned bytes and removes rejected objects', async () => {
    const t = port([job('a')]);
    const s = await runScanQueue(t.p, answers({ status: 'clean', engine: 'e' }));
    expect(t.finished).toEqual([['a', 'clean', SHA]]);
    expect(s.verification).toEqual({ checked: 1, clean: 1, infected: 0, waiting: 0 });
    expect(t.deleted).toEqual(['gone']);
  });
  it('never scans bytes that are not the registered ones', async () => {
    const t = port([job('a', 'f'.repeat(64))]);
    await runScanQueue(t.p, async () => { throw new Error('must not scan'); });
    expect(t.finished).toEqual([['a', 'integrity', null]]);
  });
  it('records why a file cannot be checked', async () => {
    const t = port([job('a')]);
    await runScanQueue(t.p, answers({ status: 'unscannable', engine: 'e', reason: 'encrypted' }));
    expect(t.finished).toEqual([['a', 'encrypted', null]]);
  });
  it('stops after the first item when the scanner is down', async () => {
    const t = port([job('a'), job('b')]);
    await runScanQueue(t.p, answers({ status: 'unavailable', engine: 'e', reason: 'timeout' }));
    expect(t.finished).toEqual([['a', 'unavailable', null]]);
    expect(t.left()).toBe(1);
  });
});
