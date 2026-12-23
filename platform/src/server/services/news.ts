import { failFrom, ok, type Db, type Result } from './result';
import type { ConditionSet } from '@/lib/conditions';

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
  related: { slug: string; title: string; category: NewsCategory; cover_path?: string | null }[];
  /** True when the database sent only a preview of the body (signed-out reader, gated category). Absent on staff reads. */
  gated?: boolean;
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

export interface InsightMedia {
  id: string;
  kind: 'image' | 'document';
  path: string;
  alt: string | null;
  caption: string | null;
  credit: string | null;
  label: string | null;
}
export interface InsightExtra {
  cover_alt: string | null;
  cover_caption: string | null;
  cover_credit: string | null;
  video_id: string | null;
  event_starts_on: string | null;
  event_ends_on: string | null;
  event_venue: string | null;
  event_organiser: string | null;
  event_fee: string | null;
  event_url: string | null;
  media: InsightMedia[];
  mark: { useful: boolean | null; remind: boolean; checked: number[] } | null;
}
export interface NewsMark {
  post_id: string;
  useful: boolean | null;
  remind: boolean;
  category: NewsCategory;
  slug: string;
  title: string;
  on: string | null;
}
export interface UpcomingItem {
  slug: string;
  title: string;
  category: NewsCategory;
  on: string;
  ends_on: string | null;
  event: boolean;
  venue: string | null;
  language: NewsLanguage;
}
export interface TrendingItem {
  slug: string;
  title: string;
  category: NewsCategory;
  cover_path: string | null;
  language: NewsLanguage;
}
export interface NewsFeedback {
  useful: number;
  not_relevant: number;
  reports: { id: string; reason: string; detail: string | null; at: string }[];
}
export type CardMeta = Record<string, { event_starts_on: string | null; event_ends_on?: string | null; event_venue: string | null; video: boolean }>;

export const getInsightExtra = (db: Db, id: string) => rpc<InsightExtra>(db, 'insight_extra', { p_id: id });
export const newsConditions = (db: Db, ids: string[]) => rpc<Record<string, ConditionSet>>(db, 'news_conditions', { p_ids: ids });
export interface AdminConditions {
  conditions: ConditionSet | null;
  notify: boolean;
  effective: ConditionSet | null;
  sectors: string[];
  states: string[];
  distribution: { distributed_at: string; matched: number; incomplete: number; not_matched: number; notices: number } | null;
}
export const adminNewsConditions = (db: Db, id: string) => rpc<AdminConditions>(db, 'admin_news_conditions', { p_id: id });
export const adminSetNewsConditions = (db: Db, id: string, conditions: ConditionSet | null, notify: boolean) =>
  rpc<null>(db, 'admin_news_set_conditions', { p_id: id, p_conditions: conditions, p_notify: notify });
export const cardMeta = (db: Db, ids: string[]) => rpc<CardMeta>(db, 'insights_card_meta', { p_ids: ids });
export const upcomingInsights = (db: Db, language: NewsLanguage | null, limit = 6) => rpc<UpcomingItem[]>(db, 'insights_upcoming', { p_language: language, p_limit: limit });
export const trendingInsights = (db: Db, language: NewsLanguage | null, limit = 4) => rpc<TrendingItem[]>(db, 'insights_trending', { p_language: language, p_limit: limit });
export const markNews = (db: Db, id: string, data: { useful?: boolean | null; remind?: boolean; checked?: number[] }) => rpc<null>(db, 'news_mark', { p_post: id, p_data: data });
export const myNewsMarks = (db: Db) => rpc<NewsMark[]>(db, 'news_my_marks', {});
export const reportNews = (db: Db, id: string, reason: string, detail: string) => rpc<null>(db, 'news_report', { p_post: id, p_reason: reason, p_detail: detail });
export const adminSaveInsightExtra = (db: Db, id: string, data: Record<string, unknown>) => rpc<null>(db, 'admin_insight_extra_save', { p_id: id, p_data: data });
export const adminAddMedia = (db: Db, post: string, data: Record<string, unknown>) => rpc<string>(db, 'admin_news_media_add', { p_post: post, p_data: data });
export const adminRemoveMedia = (db: Db, post: string, media: string) => rpc<{ kind: 'image' | 'document'; path: string }>(db, 'admin_news_media_remove', { p_post: post, p_media: media });
export const adminNewsFeedback = (db: Db, post: string) => rpc<NewsFeedback>(db, 'admin_news_feedback', { p_post: post });
export const adminResolveReport = (db: Db, report: string) => rpc<null>(db, 'admin_news_report_resolve', { p_report: report });
