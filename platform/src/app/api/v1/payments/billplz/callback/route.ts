import type { NextRequest } from 'next/server';
import { getBillplzConfig } from '@/lib/billplz';
import { handleBillplzCallback } from '@/server/services/payments';
import * as priv from '@/server/privileged';

export const dynamic = 'force-dynamic';

/**
 * Billplz payment callback (public, HTTPS in production). Off (404) unless BILLPLZ_ENABLED=true and every BILLPLZ_* value is set.
 * A missing or wrong X Signature is refused before any database write. 200 is returned only after the database accepted the
 * update; anything else is non-200 so Billplz retries. Repeats are safe: a paid payment never changes again.
 */
export async function POST(request: NextRequest) {
  const cfg = getBillplzConfig();
  if (!cfg) return new Response(null, { status: 404 });
  const raw = (await request.text()).slice(0, 20_000);
  const fields: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(raw)) fields[k] = v;
  const outcome = await handleBillplzCallback(fields, cfg.xSignatureKey, async (a) => {
    const r = await priv.paymentRpc('service_payment_callback', {
      p_bill_id: a.billId,
      p_paid: a.paid,
      p_state: a.state,
      p_amount_sen: a.amountSen,
      p_paid_at: a.paidAt,
      p_raw: a.raw,
    });
    if (r.error) return { error: /payment_not_found|amount_mismatch/.exec(r.error.message)?.[0] ?? 'db_error' };
    return { status: String(r.data) };
  });
  if (outcome.httpStatus !== 200) console.error('billplz callback refused', { reason: outcome.reason });
  return new Response(outcome.httpStatus === 200 ? 'OK' : null, { status: outcome.httpStatus });
}
