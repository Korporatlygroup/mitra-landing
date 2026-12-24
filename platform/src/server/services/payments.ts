import { buildBillForm, parseCallback, verifyXSignature, type BillplzConfig } from '@/lib/billplz';
import type { MembershipPlanKey } from '@/lib/membership/plans';

/**
 * Billplz payment flows. I/O is injected (service-role RPCs from route handlers or actions, and fetch), so this file
 * never reads the service key and can be tested with mocks. Membership is activated ONLY by applyCallback after a
 * verified signature; the redirect page never calls anything here that writes.
 */

export type ApplyCallback = (args: { billId: string; paid: boolean; state: string; amountSen: number; paidAt: string | null; raw: Record<string, string> }) => Promise<{ status: string } | { error: string }>;

export type CallbackOutcome = { httpStatus: 200; status: string } | { httpStatus: 400 | 401 | 404 | 422 | 500; reason: string };

/** "2018-09-27 15:15:09 +0800" -> ISO 8601. Null when the value has another shape (the database then uses now()). */
export function billplzTimeToIso(v: string | null): string | null {
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}) ?([+-]\d{2}):?(\d{2})$/.exec(v.trim());
  return m ? `${m[1]}T${m[2]}${m[3]}:${m[4]}` : null;
}

/**
 * Handles one Billplz callback. Rejects (no database write) when the signature is missing or wrong, or the fields are
 * malformed. Returns 200 only after the database accepted the update; any failure is non-200 so Billplz retries.
 * Idempotent: the database leaves a paid payment unchanged and does not activate twice.
 */
export async function handleBillplzCallback(fields: Record<string, string>, xSignatureKey: string, apply: ApplyCallback): Promise<CallbackOutcome> {
  if (!fields.x_signature) return { httpStatus: 401, reason: 'missing_signature' };
  if (!(await verifyXSignature(fields, xSignatureKey))) return { httpStatus: 401, reason: 'bad_signature' };
  const cb = parseCallback(fields);
  if (!cb) return { httpStatus: 400, reason: 'malformed' };
  const r = await apply({ billId: cb.billId, paid: cb.paid, state: cb.state, amountSen: cb.amountSen, paidAt: billplzTimeToIso(cb.paidAt), raw: fields });
  if ('error' in r) {
    if (r.error === 'payment_not_found') return { httpStatus: 404, reason: r.error };
    if (r.error === 'amount_mismatch') return { httpStatus: 422, reason: r.error };
    return { httpStatus: 500, reason: 'db_error' };
  }
  return { httpStatus: 200, status: r.status };
}

export interface StartPaymentDeps {
  /** Creates the pending row as the signed-in user (RPC payment_create; the amount comes from the database). */
  createPending(orgId: string, plan: MembershipPlanKey): Promise<{ paymentId: string; amountSen: number } | { error: string }>;
  setBill(paymentId: string, billId: string): Promise<{ error?: string }>;
  markFailed(paymentId: string): Promise<void>;
  fetch: typeof fetch;
}

export type StartPaymentResult = { ok: true; url: string } | { ok: false; errorKey: string };

/** Creates a pending payment, then the Billplz bill, and returns the bill page URL to send the user to. */
export async function startPayment(
  cfg: BillplzConfig,
  input: { orgId: string; plan: MembershipPlanKey; email: string; name: string; description: string; callbackUrl: string; redirectUrl: string },
  deps: StartPaymentDeps,
): Promise<StartPaymentResult> {
  const pending = await deps.createPending(input.orgId, input.plan);
  if ('error' in pending) return { ok: false, errorKey: pending.error };
  let body: URLSearchParams;
  try {
    body = buildBillForm({
      collectionId: cfg.collectionId,
      email: input.email,
      name: input.name,
      amountSen: pending.amountSen,
      description: input.description,
      callbackUrl: input.callbackUrl,
      redirectUrl: `${input.redirectUrl}${input.redirectUrl.includes('?') ? '&' : '?'}payment=${pending.paymentId}`,
      reference: pending.paymentId,
    });
  } catch {
    await deps.markFailed(pending.paymentId);
    return { ok: false, errorKey: 'payment_config' };
  }
  let bill: { id?: unknown; url?: unknown };
  try {
    const res = await deps.fetch(`${cfg.baseUrl}/v3/bills`, {
      method: 'POST',
      headers: { authorization: `Basic ${btoa(`${cfg.apiKey}:`)}`, 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`billplz ${res.status}`);
    bill = (await res.json()) as typeof bill;
  } catch {
    await deps.markFailed(pending.paymentId);
    return { ok: false, errorKey: 'payment_unavailable' };
  }
  const id = typeof bill.id === 'string' ? bill.id : '';
  const url = typeof bill.url === 'string' ? bill.url : '';
  if (!id || !/^https:\/\//.test(url)) {
    await deps.markFailed(pending.paymentId);
    return { ok: false, errorKey: 'payment_unavailable' };
  }
  const set = await deps.setBill(pending.paymentId, id);
  if (set.error) return { ok: false, errorKey: 'payment_unavailable' };
  return { ok: true, url };
}
