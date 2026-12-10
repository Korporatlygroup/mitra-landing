'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { failure, success, type FormState } from '@/lib/form-state';
import { localeSchema, MY_STATES, uuidSchema } from '@/lib/schemas';
import { detectImageKind } from '@/lib/image-upload';
import { MARKETS } from '@/lib/gov-relevance';
import { actionUser } from '@/server/action-user';
import { COVERS_BUCKET, uploadToBucket } from '@/server/privileged';
import { adminSaveNews, adminSetNewsStatus, NEWS_CATEGORIES, adminSetNewsTags, adminSaveInsight, NEWS_TAGS } from '@/server/services/news';

const schema = z.object({
  locale: localeSchema,
  id: z.preprocess((v) => (v === '' || v == null ? undefined : v), uuidSchema.optional()),
  version: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(1).optional()),
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(400),
  body: z.string().trim().min(10).max(20000),
  category: z.enum(NEWS_CATEGORIES),
  language: z.enum(['en', 'ta', 'ms']),
  deadline_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  publish_at: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(40).optional()),
  publisher: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(120).optional()),
  source_url: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(500).optional()),
  source_published_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  retrieved_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  intent: z.enum(['save', 'review', 'publish', 'draft', 'archive']),
  social_summary: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(280).optional()),
  business_slug: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().regex(/^[a-z0-9-]{2,100}$/).optional()),
  keywords: z.string().max(400).default(''),
});

// Covers are small on purpose (the plain-page body limit is 1 MB).
const MAX_COVER = 800 * 1024;

/** Save an article and, if asked, send it for review, publish it (now or at a chosen
 * time), move it back to draft, or archive it. The database refuses publishing without the publish permission. */
export async function saveNewsPostAction(_prev: FormState, f: FormData): Promise<FormState> {
  const raw = Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === 'string'));
  const p = schema.safeParse(raw);
  if (!p.success) return failure('invalid_input', { title: String(raw.title ?? ''), summary: String(raw.summary ?? ''), body: String(raw.body ?? '') });
  const d = p.data;
  const sectors = f.getAll('sectors').map(String).filter((s) => /^[a-z0-9-]{2,40}$/.test(s));
  const states = f.getAll('states').map(String).filter((s) => (MY_STATES as readonly string[]).includes(s));
  let publishAt: string | null = null;
  if (d.publish_at) {
    const when = new Date(d.publish_at);
    if (Number.isNaN(when.getTime())) return failure('invalid_date');
    publishAt = when.toISOString();
  }
  const { supabase, user } = await actionUser();
  if (!user) return failure('unauthenticated');
  // Checked before anything is saved, so a refused publish does not leave a duplicate draft behind. The database enforces it too.
  if (d.intent === 'publish' && (d.category === 'stories' || d.business_slug) && !f.get('consent_confirmed')) return failure('consent_required');
  const file = f.get('cover');
  let cover: { bytes: Uint8Array; kind: 'png' | 'jpg' | 'webp'; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_COVER) return failure('cover_too_large');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = detectImageKind(bytes);
    if (!kind) return failure('invalid_input');
    const ext = kind === 'jpeg' ? 'jpg' : kind;
    cover = { bytes, kind: ext, type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` };
  }
  const saved = await adminSaveNews(
    supabase,
    d.id ?? null,
    { title: d.title, summary: d.summary, body: d.body, category: d.category, language: d.language, deadline_on: d.deadline_on ?? '', publish_at: publishAt ?? '', sectors, states,
      source_url: d.source_url ?? '', publisher: d.publisher ?? '', source_published_on: d.source_published_on ?? '', retrieved_on: d.retrieved_on ?? '' },
    d.version ?? null,
  );
  if (!saved.ok) return failure(saved.errorKey);
  // The staff check above ran first, so an upload only happens for someone allowed to edit this article.
  let coverPath: string | undefined = f.get('remove_cover') ? '' : undefined;
  if (cover) {
    const path = `${crypto.randomUUID()}.${cover.kind}`;
    if (!(await uploadToBucket(COVERS_BUCKET, path, cover.bytes, cover.type)).ok) return failure('generic');
    coverPath = path;
  }
  const extra = await adminSaveInsight(supabase, saved.data.id, {
    keywords: d.keywords.split(',').map((k) => k.trim()).filter(Boolean),
    markets: f.getAll('markets').map(String).filter((m) => (MARKETS as readonly string[]).includes(m)),
    featured: Boolean(f.get('featured')),
    social_summary: d.social_summary ?? '',
    business_slug: d.business_slug ?? '',
    consent_confirmed: Boolean(f.get('consent_confirmed')),
    programme_ids: f.getAll('programme_ids').map(String).filter((v) => uuidSchema.safeParse(v).success),
    ...(coverPath === undefined ? {} : { cover_path: coverPath }),
  });
  if (!extra.ok) return failure(extra.errorKey);
  const tagged = await adminSetNewsTags(supabase, saved.data.id, f.getAll('tags').map(String).filter((v) => (NEWS_TAGS as readonly string[]).includes(v)));
  if (!tagged.ok) return failure(tagged.errorKey);
  const status = d.intent === 'review' ? 'in_review' : d.intent === 'publish' ? 'published' : d.intent === 'draft' ? 'draft' : d.intent === 'archive' ? 'archived' : null;
  if (status) {
    const r = await adminSetNewsStatus(supabase, saved.data.id, status, status === 'published' ? publishAt : null, saved.data.version);
    if (!r.ok) return failure(r.errorKey);
  }
  revalidatePath('/', 'layout');
  if (!d.id) redirect(`/${d.locale}/admin/news/${saved.data.id}?saved=1`);
  return success(status ? 'news2.admin.statusDone' : 'news2.admin.saved');
}
