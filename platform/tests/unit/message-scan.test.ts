import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fitWithin, needsReencode } from '@/lib/attachment-client';
import { runMessageScans, type MessageScanJob, type MessageScanPort } from '@/server/message-scan';
import type { ScanOutcome } from '@/server/clamd-protocol';

const bytes = new TextEncoder().encode('hello report');
const sha = createHash('sha256').update(bytes).digest('hex');
const job = (over: Partial<MessageScanJob> = {}): MessageScanJob => ({ id: 'a1', storage_path: 'enq/e/a1.pdf', mime_type: 'application/pdf', sha256: sha, lease: 'L', ...over });

function port(jobs: MessageScanJob[], over: Partial<MessageScanPort> = {}, purges: string[] = []) {
  const log: string[] = [];
  const queue = [...jobs];
  const p: MessageScanPort = {
    claimMessageScans: async () => { const j = queue.shift(); return j ? [j] : []; },
    finishMessageScan: async (j, result, engine, hash) => { log.push(`finish:${j.id}:${result}:${hash ? 'sha' : '-'}`); return true; },
    expireStagedMessageAttachments: async () => { log.push('expire'); return 0; },
    listMessageAttachmentPurges: async () => purges,
    completeMessageAttachmentPurge: async (path) => { log.push(`purged:${path}`); },
    downloadFromBucket: async () => new Blob([bytes]),
    deleteFromBucket: async (_b, path) => { log.push(`delete:${path}`); return true; },
    ...over,
  };
  return { p, log };
}
const answer = (o: ScanOutcome) => async () => o;

describe('the message attachment scan sweep', () => {
  it('marks a clean file clean and records the hash it checked', async () => {
    const { p, log } = port([job()]);
    const s = await runMessageScans(p, answer({ status: 'clean', engine: 'clamd' }));
    expect(s).toMatchObject({ checked: 1, clean: 1, infected: 0 });
    expect(log).toContain('finish:a1:clean:sha');
  });
  it('marks an infected file infected, and its object is deleted from the list the database gives', async () => {
    const { p, log } = port([job()], {}, ['enq/e/a1.pdf']);
    const s = await runMessageScans(p, answer({ status: 'infected', engine: 'clamd', signature: 'Eicar' }));
    expect(s).toMatchObject({ infected: 1, purged: 1 });
    expect(log.indexOf('finish:a1:infected:-')).toBeLessThan(log.indexOf('delete:enq/e/a1.pdf'));
    expect(log).toContain('purged:enq/e/a1.pdf');
  });
  it('keeps a file waiting (never clean) when the scanner is down, and stops the sweep', async () => {
    const { p, log } = port([job(), job({ id: 'a2' })]);
    const s = await runMessageScans(p, answer({ status: 'unavailable', engine: 'clamd', reason: 'timeout' }));
    expect(s.clean).toBe(0);
    expect(s.waiting).toBe(1);
    expect(log.filter((l) => l.startsWith('finish:'))).toEqual(['finish:a1:unavailable:-']);
  });
  it('does not call a file clean when the stored bytes are not the ones registered', async () => {
    const { p, log } = port([job({ sha256: 'f'.repeat(64) })]);
    const s = await runMessageScans(p, answer({ status: 'clean', engine: 'clamd' }));
    expect(s.clean).toBe(0);
    expect(log).toContain('finish:a1:integrity:-');
  });
  it('records an encrypted file as one that needs a plain copy', async () => {
    const { p, log } = port([job()]);
    await runMessageScans(p, answer({ status: 'unscannable', engine: 'clamd', reason: 'encrypted' }));
    expect(log).toContain('finish:a1:encrypted:-');
  });
  it('claims nothing while scanning is switched off, but still clears withdrawn files', async () => {
    const { p, log } = port([job()], {}, ['enq/e/old.png']);
    const s = await runMessageScans(p, answer({ status: 'clean', engine: 'clamd' }), { enabled: false });
    expect(s).toMatchObject({ checked: 0, purged: 1 });
    expect(log.some((l) => l.startsWith('finish:'))).toBe(false);
  });
  it('leaves a purge pending when the delete fails, so it is tried again', async () => {
    const { p, log } = port([], { deleteFromBucket: async () => false }, ['enq/e/x.png']);
    const s = await runMessageScans(p, answer({ status: 'clean', engine: 'clamd' }));
    expect(s.purged).toBe(0);
    expect(log.some((l) => l.startsWith('purged:'))).toBe(false);
  });
});

describe('photo shrinking rules', () => {
  it('fits inside the longest side and never enlarges', () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3000, 4000, 2048)).toEqual({ width: 1536, height: 2048 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
  it('shrinks big or heavy photos, keeps small ones as they are', () => {
    expect(needsReencode(4032, 3024, 3_000_000)).toBe(true);
    expect(needsReencode(1600, 1200, 5_000_000)).toBe(true);
    expect(needsReencode(1600, 1200, 400_000)).toBe(false);
  });
});
