/**
 * The parts of the clamd protocol that do not depend on a transport. Used by the Node TCP client (`scanner.ts`: local and tests)
 * and by the Cloudflare container class (`cloudflare/scanner-container.ts`).
 *
 * Fail-closed contract: only a definite `stream: OK` is clean. A file clamd could not look inside (password protected, over its
 * limits) is `unscannable`, never clean. Everything else is `unavailable`, and the file stays quarantined.
 */

export type ScanOutcome =
  | { status: 'clean'; engine: string }
  | { status: 'infected'; engine: string; signature: string }
  | { status: 'unscannable'; engine: string; reason: 'encrypted' | 'limits' }
  | { status: 'unavailable'; engine: string; reason: string };

export const ENGINE = 'clamd';
export const unavailable = (reason: string): ScanOutcome => ({ status: 'unavailable', engine: ENGINE, reason });

/** Signatures older than this are not trusted to call a file clean. */
export const MAX_SIGNATURE_AGE_DAYS = 7;

/** Parses a clamd reply line. */
export function parseClamdReply(reply: string, engine: string = ENGINE): ScanOutcome {
  const text = reply.replace(/\0/g, '').trim();
  if (/ERROR$/.test(text)) return unavailable('clamd_error');
  if (/FOUND$/.test(text)) {
    const signature = (text.match(/^stream:\s*(.*?)\s+FOUND$/)?.[1] ?? 'unknown').slice(0, 120);
    if (signature.startsWith('Heuristics.Encrypted')) return { status: 'unscannable', engine, reason: 'encrypted' };
    if (signature.startsWith('Heuristics.Limits')) return { status: 'unscannable', engine, reason: 'limits' };
    return { status: 'infected', engine, signature };
  }
  if (/^stream:\s*OK$/.test(text)) return { status: 'clean', engine };
  return unavailable('unexpected_reply');
}

/** `ClamAV 1.5.5/28210/Sun Dec 13 06:26:32 2026` => engine label and signature date; null when there is no database date. */
export function parseVersion(reply: string): { engine: string; signaturesAt: Date } | null {
  const m = reply.replace(/\0/g, '').trim().match(/^ClamAV ([\w.+-]+)\/(\d+)\/(.+)$/);
  if (!m) return null;
  const signaturesAt = new Date(`${m[3]} UTC`);
  if (Number.isNaN(signaturesAt.getTime())) return null;
  return { engine: `clamd ${m[1]}/${m[2]}`, signaturesAt };
}

/** The INSTREAM request: command, length-prefixed chunks, zero-length end marker. */
export function* instreamFrames(bytes: Uint8Array, chunkSize = 64 * 1024): Generator<Uint8Array> {
  yield new TextEncoder().encode('zINSTREAM\0');
  for (let off = 0; off < bytes.length; off += chunkSize) {
    const part = bytes.subarray(off, Math.min(off + chunkSize, bytes.length));
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, part.length);
    yield length;
    yield part;
  }
  yield new Uint8Array(4);
}
