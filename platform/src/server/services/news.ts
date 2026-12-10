import { failFrom, ok, type Db, type Result } from './result';

/** News and bulletins: published feed (public), saved posts, topic preferences, and staff publishing. */

export const NEWS_CATEGORIES = ['grants', 'financing', 'equipment', 'training', 'trade_fairs', 'ai_digital', 'news', 'policy', 'export', 'sourcing', 'guides', 'stories', 'deadlines', 'community'] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];
/** Finer topics a post can be tagged with, and a person can follow. */
export const NEWS_TAGS = ['equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international'] as const;
export type NewsTag = (typeof NEWS_TAGS)[number];
export type NewsLanguage = 'en' | 'ta' | 'ms';

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  category: NewsCategory;
  tags?: NewsTag[];
  sectors: string[];
  states: string[];
  language: NewsLanguage;
  deadline_on: string | null;
  published_at: string;
  publisher?: string | null;
  source_published_on?: string | null;
  saved: boolean;
  slug: string;
  markets?: string[];
  featured?: boolean;
  cover_path?: string | null;
  programmes?: string[];
}
export interface NewsDetail extends NewsItem {
  body: string;
  source_url?: string | null;
  retrieved_on?: string | null;
}
export interface Insight extends Omit<NewsDetail, 'programmes'> {
  tags: NewsTag[];
  markets: string[];
  keywords: string[];
  updated_at: string;
  cover_path: string | null;
  social_summary: string | null;
  business_slug: string | null;
  programmes: string[];
  related: { slug: string; title: string; category: NewsCategory }[];
}
export interface InsightDetail {
  programme_ids: string[];
  programmes: { id: string; name: string }[];
  history: { action: string; at: string }[];
  stats: { metric: string; source: string; total: number }[];
}
export interface NewsPrefs {
  grants: boolean;
  training: boolean;
  deadlines: boolean;
  community: boolean;
  equipment: boolean;
  financing: boolean;
  trade_fairs: boolean;
  ai_adoption: boolean;
  international: boolean;
  weekly_email: boolean;
  digest_frequency: 'weekly' | 'fortnightly';
  language: NewsLanguage;
}
export interface AdminNewsRow {
  id: string;
  title: string;
  summary: string;
  category: NewsCategory;
  language: NewsLanguage;
  status: 'draft' | 'in_review' | 'published' | 'archived';
  publish_at: string | null;
  deadline_on: string | null;
  version: number;
  updated_at: string;
  sectors: string[];
  states: string[];
  live: boolean;
}

async function rpc<T>(db: Db, fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await db.rpc(fn, args);
  return error ? failFrom(error) : ok(data as T);
}

export const NEWS_PAGE = 12;

export const listNews = (db: Db, f: { category?: NewsCategory | NewsTag | null; language?: NewsLanguage | null; sector?: string | null; state?: string | null; savedOnly?: boolean; page?: number; limit?: number }) =>
  rpc<{ total: number; items: NewsItem[] }>(db, 'news_list', {
    p_category: f.category ?? null,
    p_language: f.language ?? null,
    p_sector: f.sector ?? null,
    p_state: f.state ?? null,
    p_saved_only: f.savedOnly ?? false,
    p_limit: f.limit ?? NEWS_PAGE,
    p_offset: ((f.page ?? 1) - 1) * (f.limit ?? NEWS_PAGE),
  });
export const getInsight = (db: Db, key: string) => rpc<Insight>(db, 'insight_get', { p_key: key });
export const searchInsights = (db: Db, query: string, language: NewsLanguage | null) => rpc<NewsItem[]>(db, 'insights_search', { p_query: query, p_language: language, p_limit: 30 });
export const adminSaveInsight = (db: Db, id: string, data: Record<string, unknown>) => rpc<null>(db, 'admin_insight_save', { p_id: id, p_data: data });
export const adminInsightDetail = (db: Db, id: string) => rpc<InsightDetail>(db, 'admin_insight_detail', { p_id: id });
export const newsDeadlines = (db: Db, limit = 5) => rpc<{ id: string; title: string; deadline_on: string }[]>(db, 'news_deadlines', { p_limit: limit });
export const saveNews = (db: Db, id: string) => rpc<null>(db, 'news_save', { p_id: id });
export const unsaveNews = (db: Db, id: string) => rpc<null>(db, 'news_unsave', { p_id: id });
export const getNewsPrefs = (db: Db) => rpc<NewsPrefs>(db, 'news_get_prefs', {});
export const setNewsPrefs = (db: Db, data: Partial<NewsPrefs>) => rpc<null>(db, 'news_set_prefs', { p_data: data });

export const adminListNews = (db: Db) => rpc<AdminNewsRow[]>(db, 'admin_news_list', {});
export const adminGetNews = (db: Db, id: string) => rpc<Record<string, unknown>>(db, 'admin_news_get', { p_id: id });
export const adminSaveNews = (db: Db, id: string | null, data: Record<string, unknown>, expectedVersion: number | null) =>
  rpc<{ id: string; version: number; status: string }>(db, 'admin_news_save', { p_id: id, p_data: data, p_expected_version: expectedVersion });
export const adminSetNewsStatus = (db: Db, id: string, status: 'draft' | 'in_review' | 'published' | 'archived', publishAt: string | null, expectedVersion: number) =>
  rpc<null>(db, 'admin_news_set_status', { p_id: id, p_status: status, p_publish_at: publishAt, p_expected_version: expectedVersion });
export const adminNewsTags = (db: Db, id: string) => rpc<NewsTag[]>(db, 'admin_news_tags', { p_id: id });
export const adminSetNewsTags = (db: Db, id: string, tags: string[]) => rpc<null>(db, 'admin_news_set_tags', { p_id: id, p_tags: tags });
