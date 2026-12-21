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
// The image ships a signature database that can be older than the Worker's 7-day limit; freshclam updates it on start, so the Worker
// answers "unavailable: stale_signatures" until that finishes. Wait for the update (up to 5 minutes), never accept an unscanned file.
let first = await scan(clean);
while (first.status === 'unavailable' && first.reason === 'stale_signatures' && Date.now() - started < 300_000) {
  await new Promise((r) => setTimeout(r, 10_000));
  first = await scan(clean);
}
console.log(`cold start and first scan: ${Math.round((Date.now() - started) / 1000)} s`, first);
assert.equal(first.status, 'clean');
assert.equal((await scan(eicar)).status, 'infected');
assert.equal((await scan(Buffer.alloc(10 * 1024 * 1024, 0x20))).status, 'clean');
assert.deepEqual((await Promise.all([clean, eicar, clean, clean].map(scan))).map((r) => r.status), ['clean', 'infected', 'clean', 'clean']);
console.log('container class: all checks passed');
