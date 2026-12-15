import type { NextRequest } from 'next/server';
import { bearerMatches } from '@/lib/http-safety';
import * as priv from '@/server/privileged';
import { scanBytes, scannerConfigured } from '@/server/scanner';
import { runScanQueue } from '@/server/scan-queue';

export const dynamic = 'force-dynamic';
// The sweep: the Cron Trigger calls it every two minutes. It claims due files only and stops starting new ones after a minute.
export const maxDuration = 300;

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

/**
 * Scans only: the cron calls this route, so nothing that sends messages or removes unrelated files belongs here.
 *
 * Scheduled scan of quarantined (pending or failed) verification documents, supplier documents and product images. Disabled (404) when CRON_SECRET is unset; otherwise needs
 * `Authorization: Bearer ${CRON_SECRET}` (constant-time comparison).
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response(JSON.stringify({ ok: false }), { status: 404, headers });
  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return new Response(JSON.stringify({ ok: false }), { status: 401, headers: { ...headers, 'WWW-Authenticate': 'Bearer' } });
  }
  const scans = await runScanQueue(priv, scanBytes, { enabled: scannerConfigured() });
  const waiting = async (list: (limit: number) => Promise<unknown[]>) => (await list(100)).length;
  const summary = { ...scans.verification, remaining: await waiting(priv.listUnscanned) };
  const supplier_documents = { ...scans.supplier, remaining: await waiting(priv.listUnscannedSupplierDocuments) };
  const product_media = { ...scans.product, remaining: await waiting(priv.listUnscannedProductMedia) };
  return new Response(JSON.stringify({ ok: true, ...summary, supplier_documents, product_media }), { status: 200, headers });
}
