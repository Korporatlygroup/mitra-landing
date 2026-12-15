'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { failure, type FormState } from '@/lib/form-state';
import { nonSecretValues, parseForm } from '@/lib/form';
import { createOrgSchema, localeSchema } from '@/lib/schemas';
import { safeRedirectPath } from '@/lib/safe-redirect';
import { createClient } from '@/lib/supabase/server';
import { afterCreatePath } from '@/lib/guides/next-step';
import { createOrg } from '@/server/services/orgs';

const schema = createOrgSchema.extend({ locale: localeSchema });

export async function createOrgAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(schema, formData);
  if (!parsed.ok) return failure(parsed.errorKey, parsed.values);
  // Where the person was going when they were asked for details (same-origin paths only).
  const next = safeRedirectPath(String(formData.get('next') ?? ''), '');
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return failure('unauthenticated');

  const r = await createOrg(supabase, parsed.data.type, parsed.data.name);
  if (!r.ok) {
    // Missing consent: send the user to accept it, then bring them back here.
    if (r.errorKey === 'consent_required') {
      const l = parsed.data.locale;
      redirect(`/${l}/account?next=${encodeURIComponent(`/${l}/orgs/new${next ? `?next=${encodeURIComponent(next)}` : ''}`)}`);
    }
    return failure(r.errorKey, nonSecretValues(parsed.raw));
  }
  if (!z.uuid().safeParse(r.data).success) return failure('internal');
  redirect(next || afterCreatePath(parsed.data.type, parsed.data.locale, r.data));
}
