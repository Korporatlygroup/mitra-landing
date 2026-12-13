'use server';

import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { mapRpcError } from '@/lib/errors';
import { parseForm } from '@/lib/form';
import { failure, type FormState } from '@/lib/form-state';
import { interestSchema } from '@/lib/schemas';
import { interestRpc } from '@/server/privileged';

/**
 * "Express interest" for visitors who are not signed in. The service role calls exactly one function, which repeats every
 * validation rule and limits how often one address, one email and everybody together can send. Nothing is emailed.
 */
export async function expressInterestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = parseForm(interestSchema, formData);
  if (!p.ok) return failure(p.errorKey, p.values);
  const { locale, key, website, consent, ...data } = p.data;
  const done = `/${locale}/express-interest?sent=1`;
  // The hidden field is empty for people. A filled one is an automated submission: answer as usual and keep nothing.
  if (website) redirect(done);

  const h = await headers();
  const address = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  const r = await interestRpc('service_submit_interest', {
    p_key: key,
    p_data: { ...data, locale, consent: consent === 'on' },
    p_ip_hash: address ? createHash('sha256').update(address).digest('hex') : null,
  });
  if (r.error) {
    const errorKey = mapRpcError(r.error);
    return failure(errorKey === 'rate_limited' ? 'interest_rate_limited' : errorKey, p.raw);
  }
  redirect(done);
}
