import type { NextRequest } from 'next/server';
import { bearerMatches } from '@/lib/http-safety';
import * as priv from '@/server/privileged';
import { scanBytes, scannerConfigured } from '@/server/scanner';
import { runMessageScans } from '@/server/message-scan';
import { runPostScans } from '@/server/post-scan';
import { runSupportScans } from '@/server/support-scan';
import { runScanQueue } from '@/server/scan-queue';

export const dynamic = 'force-dynamic';
// The sweep: the Cron Trigger calls it every two minutes. It claims due files only and stops starting new ones after a minute.
export const maxDuration = 300;

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

/**
 * Scans only by default, which is how the cron calls it: nothing else starts, and no message is sent. The sourcing file cleanup
 * and quote reminders run only when a caller asks for them with `?sourcing=1`; nothing is scheduled to do that.
 *
 * Scheduled scan of quarantined (pending or failed) verification documents, supplier documents, product images and files shared in conversations. Disabled (404) when CRON_SECRET is unset; otherwise needs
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
  // Files shared in conversations: scanned the same way; also removes objects of withdrawn, blocked and expired files.
  // Not part of the JSON answer: that shape is a contract the operators and tests rely on.
  await runMessageScans(priv, scanBytes, { enabled: scannerConfigured() });
  await runPostScans(priv, scanBytes, { enabled: scannerConfigured() });
  await runSupportScans(priv, scanBytes, { enabled: scannerConfigured() });
  if (request.nextUrl.searchParams.get('sourcing') === '1') {
    await priv.cleanupSourcingDocuments(10);
    await priv.sendSourcingReminders(20);
  }
  return new Response(JSON.stringify({ ok: true, ...summary, supplier_documents, product_media }), { status: 200, headers });
}
