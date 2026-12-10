'use server';

import { revalidatePath } from 'next/cache';
import { localeSchema, uuidSchema } from '@/lib/schemas';
import { actionUser } from '@/server/action-user';
import { failure, success, type FormState } from '@/lib/form-state';
import { markNews, reportNews, saveNews, setNewsPrefs, unsaveNews, type NewsPrefs } from '@/server/services/news';

/** Save or unsave a post for the signed-in person. */
export async function toggleSaveNewsAction(formData: FormData): Promise<void> {
  const id = uuidSchema.safeParse(formData.get('postId'));
  const locale = localeSchema.catch('en').parse(formData.get('locale'));
  const { supabase, user } = await actionUser();
  if (!user || !id.success) return;
  const r = formData.get('save') === '1' ? await saveNews(supabase, id.data) : await unsaveNews(supabase, id.data);
  if (r.ok) revalidatePath(`/${locale}/news`, 'layout');
}

/** One preference changed in the "Your bulletin" box: saved right away, no separate button. */
export async function updateNewsPrefsAction(data: Partial<NewsPrefs>): Promise<{ ok: boolean }> {
  const clean: Partial<NewsPrefs> = {};
  for (const k of ['grants', 'training', 'deadlines', 'community', 'equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international', 'weekly_email'] as const) if (typeof data[k] === 'boolean') clean[k] = data[k];
  if (data.language === 'en' || data.language === 'ta' || data.language === 'ms') clean.language = data.language;
  if (data.digest_frequency === 'weekly' || data.digest_frequency === 'fortnightly') clean.digest_frequency = data.digest_frequency;
  const { supabase, user } = await actionUser();
  if (!user) return { ok: false };
  const r = await setNewsPrefs(supabase, clean);
  if (r.ok) revalidatePath('/', 'layout');
  return { ok: r.ok };
}

const FOLLOWABLE = ['grants', 'training', 'deadlines', 'community', 'equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international'] as const;

/** Follow or unfollow a topic: the same preference the bulletin box and the digest use. */
export async function followTopicAction(formData: FormData): Promise<void> {
  const topic = FOLLOWABLE.find((k) => k === formData.get('topic'));
  const { supabase, user } = await actionUser();
  if (!user || !topic) return;
  const r = await setNewsPrefs(supabase, { [topic]: formData.get('follow') === '1' });
  if (r.ok) revalidatePath('/', 'layout');
}

/** Useful / not relevant, and remind me. */
export async function markNewsAction(formData: FormData): Promise<void> {
  const id = uuidSchema.safeParse(formData.get('postId'));
  const { supabase, user } = await actionUser();
  if (!user || !id.success) return;
  const useful = formData.get('useful');
  const remind = formData.get('remind');
  const r = await markNews(supabase, id.data, {
    ...(useful === 'yes' ? { useful: true } : useful === 'no' ? { useful: false } : useful === 'clear' ? { useful: null } : {}),
    ...(remind === '1' ? { remind: true } : remind === '0' ? { remind: false } : {}),
  });
  if (r.ok) revalidatePath('/', 'layout');
}

/** Ticks on the document checklist, kept with the account. */
export async function saveChecklistAction(postId: string, checked: number[]): Promise<{ ok: boolean }> {
  const id = uuidSchema.safeParse(postId);
  const { supabase, user } = await actionUser();
  if (!user || !id.success || !Array.isArray(checked)) return { ok: false };
  const r = await markNews(supabase, id.data, { checked: checked.filter((n) => Number.isInteger(n) && n >= 0 && n < 1000).slice(0, 40) });
  return { ok: r.ok };
}

export async function reportNewsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = uuidSchema.safeParse(formData.get('postId'));
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  const reason = String(formData.get('reason') ?? '');
  if (!id.success || !['outdated', 'incorrect', 'broken_link', 'other'].includes(reason)) return failure('invalid_input');
  const r = await reportNews(supabase, id.data, reason, String(formData.get('detail') ?? '').slice(0, 600));
  return r.ok ? success('news2.hub.reportDone') : failure(r.errorKey);
}
