'use server';

import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { actionUser } from '@/server/action-user';
import { getListing } from '@/server/services/directory';
import { startListingConversation } from '@/server/services/start-conversation';

/** Opens (or finds) the person's conversation with a business and goes straight to it. Returns only on failure. */
export async function openConversationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get('locale') ?? 'en');
  const slug = String(formData.get('slug') ?? '');
  const L = ['en', 'ms', 'ta'].includes(locale) ? locale : 'en';
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) redirect(`/${L}/directory`);
  const { supabase, user } = await actionUser();
  if (!user) redirect(`/${L}/login?next=${encodeURIComponent(`/${L}/directory/${slug}/message`)}`);
  const listing = await getListing(supabase, slug);
  if (!listing.ok) redirect(`/${L}/directory`);
  const t = await getTranslations({ locale: L, namespace: 'deals' });
  const r = await startListingConversation(supabase, user.id, slug, listing.data.name, t('msgOpeningNote'));
  if (!r.ok) redirect(`/${L}/directory/${slug}/message?error=${encodeURIComponent(r.errorKey)}`);
  redirect(`/${L}/enquiries/${r.data.id}`);
}
