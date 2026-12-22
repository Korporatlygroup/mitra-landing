/**
 * Drives the real container class in workerd (`wrangler dev -c tests/scanner/wrangler.jsonc --port 8799`, Linux/macOS with Docker):
 * cold start, clean, EICAR (built here, never written to disk), 10 MiB and concurrent scans.
 */
import assert from 'node:assert/strict';

const url = process.env.SCANNER_HARNESS_URL ?? 'http://127.0.0.1:8799/';
const scan = async (body) => (await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(300_000) })).json();
const clean = Buffer.from('%PDF-1.4\nsynthetic\n%%EOF\n');
const eicar = Buffer.from(['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(''), 'latin1');

const started = Date.now();
// The image ships a signature database that can be older than the Worker's 7-day limit (the guard in cloudflare/scanner-container.ts);
// freshclam updates it on container start and the Worker asks clamd to reload it (cloudflare/scanner-container.ts), so until that finishes the Worker correctly answers "unavailable: stale_signatures".
// Wait for a completed update, bounded, and fail with a clear message if it never arrives. The guard itself is not touched, and an
// unscanned file is never accepted.
const UPDATE_WAIT_MS = 300_000;
let first = await scan(clean);
while (first.status === 'unavailable' && first.reason === 'stale_signatures' && Date.now() - started < UPDATE_WAIT_MS) {
  await new Promise((r) => setTimeout(r, 10_000));
  first = await scan(clean);
}
if (first.status === 'unavailable' && first.reason === 'stale_signatures') {
  console.error(`FAIL: the signature database was still older than the Worker's limit ${UPDATE_WAIT_MS / 1000} s after start: freshclam did not finish an update (network to the ClamAV mirrors, or the upstream image is stale).`);
  process.exit(1);
}
console.log(`cold start and first scan: ${Math.round((Date.now() - started) / 1000)} s`, first);
assert.equal(first.status, 'clean');
assert.equal((await scan(eicar)).status, 'infected');
assert.equal((await scan(Buffer.alloc(10 * 1024 * 1024, 0x20))).status, 'clean');
assert.deepEqual((await Promise.all([clean, eicar, clean, clean].map(scan))).map((r) => r.status), ['clean', 'infected', 'clean', 'clean']);
console.log('container class: all checks passed');
