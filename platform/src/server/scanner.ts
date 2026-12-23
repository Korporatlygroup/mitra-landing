import net from 'node:net';

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { instreamFrames, parseClamdReply, unavailable, type ScanOutcome } from './clamd-protocol';

export { parseClamdReply, type ScanOutcome };

/**
 * Where files are scanned:
 * - `CLAMD_HOST` set (local development, tests, a self-run clamd): ClamAV INSTREAM over TCP from this process;
 * - otherwise the `CLAMAV` binding (Cloudflare): the ClamAV container behind `cloudflare/scanner-container.ts`;
 * - neither: uploads that need a scan are refused or stay quarantined.
 * Anything but a definite answer is `unavailable` and the file is never served.
 */

export interface ClamdOptions {
  host?: string;
  port?: number;
  timeoutMs?: number;
  chunkSize?: number;
}

export type Scanner = (bytes: Uint8Array) => Promise<ScanOutcome>;


export function scanWithClamd(bytes: Uint8Array, opts: ClamdOptions = {}): Promise<ScanOutcome> {
  const { host, port = 3310, timeoutMs = 15_000, chunkSize = 64 * 1024 } = opts;
  if (!host) return Promise.resolve(unavailable('not_configured'));

  return new Promise<ScanOutcome>((resolve) => {
    let settled = false;
    const chunks: Buffer[] = [];
    const socket = net.connect({ host, port });

    const finish = (outcome: ScanOutcome) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(outcome);
    };

    socket.setTimeout(timeoutMs, () => finish(unavailable('timeout')));
    socket.on('error', () => finish(unavailable('connection_error')));
    socket.on('data', (d: Buffer) => {
      chunks.push(d);
      // A z-command reply ends with NUL; stop as soon as we have it.
      if (d.includes(0)) finish(parseClamdReply(Buffer.concat(chunks).toString('utf8')));
    });
    socket.on('end', () => {
      if (!chunks.length) finish(unavailable('no_reply'));
      else finish(parseClamdReply(Buffer.concat(chunks).toString('utf8')));
    });
    socket.on('close', () => {
      if (!settled) finish(chunks.length ? parseClamdReply(Buffer.concat(chunks).toString('utf8')) : unavailable('closed'));
    });

    socket.on('connect', () => {
      try {
        for (const frame of instreamFrames(bytes, chunkSize)) socket.write(frame);
      } catch {
        finish(unavailable('write_error'));
      }
    });
  });
}

/** Small semaphore: at most `max` tasks run at once, the rest wait in order. */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function limit<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

/** At most 4 concurrent clamd connections per process, so uploads cannot open unlimited scanner connections. */
export const MAX_CONCURRENT_SCANS = 4;
const limit = createLimiter(MAX_CONCURRENT_SCANS);

/** The RPC surface of the container Durable Object. */
interface ScannerBinding {
  getByName(name: string): { scan(bytes: Uint8Array): Promise<ScanOutcome> };
}

/** Off switch that needs no code change: the Worker variable or secret MALWARE_SCANNING=off. Files stay quarantined. */
const switchedOff = () => process.env.MALWARE_SCANNING === 'off';

function containerBinding(): ScannerBinding | null {
  if (switchedOff()) return null;
  try {
    return (getCloudflareContext().env as { CLAMAV?: ScannerBinding }).CLAMAV ?? null;
  } catch {
    return null; // not running on Workers
  }
}

/** Without a scanner every upload would stay quarantined for ever, so uploads are switched off until one is configured. */
export const scannerConfigured = () => !switchedOff() && (Boolean(process.env.CLAMD_HOST) || containerBinding() !== null);

/** Scans now. With the container this can take a cold start (about a minute), so use it only where the caller can wait. */
export const scanBytes: Scanner = (bytes) =>
  limit(async () => {
    if (switchedOff()) return unavailable('not_configured');
    if (process.env.CLAMD_HOST) {
      return scanWithClamd(bytes, {
        host: process.env.CLAMD_HOST,
        port: process.env.CLAMD_PORT ? Number(process.env.CLAMD_PORT) : 3310,
        timeoutMs: process.env.CLAMD_TIMEOUT_MS ? Number(process.env.CLAMD_TIMEOUT_MS) : undefined,
      });
    }
    const binding = containerBinding();
    if (!binding) return unavailable('not_configured');
    try {
      return await binding.getByName('scanner').scan(bytes);
    } catch {
      return unavailable('container_error');
    }
  });

/** Pictures are accepted without a virus scan (owner decision, 23 Dec 2026). Their type, size and content are still checked and metadata stripped. */
export const notScanned: Scanner = () => Promise.resolve({ status: 'clean', engine: 'not_scanned' });

/**
 * Scan used while an upload request is waiting. A local clamd answers at once; the container may be asleep, so the file is stored as
 * `pending` and scanned by the next sweep (see `server/scan-queue.ts`).
 */
export const scanForUpload: Scanner = (bytes) =>
  process.env.CLAMD_HOST ? scanBytes(bytes) : Promise.resolve(unavailable('deferred'));

/**
 * True when stored files are scanned only by the scheduled sweep. Work started after a response is cut off after 30 seconds on
 * Workers, less than a cold start of the container, so it is not attempted.
 */
export const scansInSweep = () => !process.env.CLAMD_HOST && containerBinding() !== null;
