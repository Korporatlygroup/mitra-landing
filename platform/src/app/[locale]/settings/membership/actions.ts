'use server';

import { redirect } from 'next/navigation';
import { getBillplzConfig } from '@/lib/billplz';
import { getSiteUrl } from '@/lib/env';
import { mapRpcError } from '@/lib/errors';
import type { FormState } from '@/lib/form-state';
import { isPlanKey, PLANS } from '@/lib/membership/plans';
import { createClient } from '@/lib/supabase/server';
import { localeSchema } from '@/lib/schemas';
import * as priv from '@/server/privileged';
import { startPayment } from '@/server/services/payments';

const fail = (key: string): FormState => ({ status: 'error', messageKey: `membershipPay.${key}` });

/**
 * "Pay" on Settings > Membership & Billing. Off unless Billplz is enabled and configured. Creates a pending payment (amount set by
 * the database), creates the Billplz bill and sends the user to the bill page. Nothing is activated here: only the verified callback does that.
 */
export async function payMembershipAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const cfg = getBillplzConfig();
  if (!cfg) return fail('unavailable');
  const locale = localeSchema.catch('en').parse(formData.get('locale'));
  const plan = formData.get('plan');
  const orgId = String(formData.get('orgId') ?? '');
  if (!isPlanKey(plan) || PLANS[plan].annualPrice <= 0 || !/^[0-9a-f-]{36}$/i.test(orgId)) return fail('unavailable');
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return fail('notAllowed');
  const site = getSiteUrl();
  const r = await startPayment(
    cfg,
    {
      orgId,
      plan,
      email: data.user.email,
      name: data.user.email,
      description: `INOK ${plan === 'founding' ? 'Founding' : 'Standard'} Membership, 1 year`,
      callbackUrl: `${site}/api/v1/payments/billplz/callback`,
      redirectUrl: `${site}/${locale}/settings/membership/payment`,
    },
    {
      createPending: async (org, p) => {
        const { data: rows, error } = await supabase.rpc('payment_create', { p_org: org, p_plan: p });
        if (error) return { error: mapRpcError(error) };
        const row = (Array.isArray(rows) ? rows[0] : rows) as { payment_id: string; amount_sen: number } | undefined;
        return row ? { paymentId: row.payment_id, amountSen: row.amount_sen } : { error: 'unexpected' };
      },
      setBill: async (id, billId) => {
        const s = await priv.paymentRpc('service_payment_set_bill', { p_payment: id, p_bill_id: billId });
        return s.error ? { error: s.error.message } : {};
      },
      markFailed: async (id) => {
        await priv.paymentRpc('service_payment_fail', { p_payment: id });
      },
      fetch,
    },
  );
  if (!r.ok) return fail(r.errorKey === 'forbidden' ? 'notAllowed' : 'unavailable');
  redirect(r.url);
}
