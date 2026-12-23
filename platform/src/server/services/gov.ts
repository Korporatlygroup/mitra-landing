import { failFrom, ok, type Db, type Result } from './result';
import type { MatchRule, AssistanceProfile } from '@/lib/gov-matching';
import type { OpportunityAttrs } from '@/lib/gov-relevance';
import { withBusinessFacts } from '@/lib/gov-matching';

/** Phase 7 service wrappers for the government-assistance RPCs (public reads work without a session). */

export interface GovProgrammeRow {
  id: string;
  slug: string;
  name: string;
  agency_name: string;
  funding_type: string | null;
  amount_min: string | null;
  amount_max: string | null;
  currency: string | null;
  application_status: 'open' | 'closed' | 'upcoming' | 'unknown';
  opens_on: string | null;
  closes_on: string | null;
  last_checked_at: string | null;
  last_verified_at: string | null;
  info_url: string | null;
  application_url: string | null;
  application_channel: string | null;
  summary: string | null;
  is_stale: boolean;
  rules: MatchRule[];
  verification_status: string;
  category: string | null;
  beneficiary_type: 'entrepreneur' | 'organisation' | 'both' | null;
  sectors: string[];
  states: string[];
  attrs: OpportunityAttrs;
}

export interface GovProgrammeDetail {
  id: string;
  slug: string;
  name: string;
  agency: string;
  agency_domain: string;
  version_no: number;
  verification_status: string;
  application_status: 'open' | 'closed' | 'upcoming' | 'unknown';
  is_stale: boolean;
  last_checked_at: string | null;
  last_verified_at: string | null;
  /**
   * Reviewed plain-language content the agency data does not carry (what the programme gives, the application steps, extra conditions).
   * Absent until the additive `gov_programme_content` table is applied; the page shows these sections only when they exist.
   */
  content?: { benefits?: string[]; steps?: string[]; conditions?: string[] } | null;
  data: {
    name: string;
    description?: string;
    funding_type?: string;
    amount_min?: string;
    amount_max?: string;
    currency?: string;
    application_channel?: string;
    application_url?: string;
    info_url: string;
    opens_on?: string;
    closes_on?: string;
    documents?: string[];
    terms?: { label: string; text: string }[];
    rules?: MatchRule[];
    category?: string;
    beneficiary_type?: 'entrepreneur' | 'organisation' | 'both';
    sectors?: string[];
    states?: string[];
  } & OpportunityAttrs;
}

/** Allow-listed projection for anonymous SEO and public-information surfaces. */
export interface PublicGovProgramme {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  agency_name: string;
  agency_domain: string | null;
  category: string | null;
  funding_type: string | null;
  beneficiary_type: string | null;
  sectors: string[];
  states: string[];
  benefits: string[];
  application_status: 'open' | 'closed' | 'upcoming' | 'unknown' | null;
  opens_on: string | null;
  closes_on: string | null;
  official_info_url: string | null;
  official_application_url: string | null;
  last_verified_at: string | null;
  updated_at: string;
}

export interface GovSavedRow {
  programme_id: string;
  slug: string;
  name: string;
  agency_name: string;
  funding_type: string | null;
  application_status: string;
  closes_on: string | null;
  last_checked_at: string | null;
  last_verified_at: string | null;
  publication_state: string;
  tracking_status: string;
  note: string | null;
  applied_on: string | null;
  outcome: string | null;
  reminder_on: string | null;
  version: number;
  rules_changed: boolean;
  is_stale: boolean;
  verification_status: string;
}

export type GovProfile = AssistanceProfile & { org_id: string; version: number; sells_online?: boolean | null; online_platforms?: string | null; memberships_note?: string | null; incorporated_on?: string | null; state_of_incorporation?: string | null; country_of_incorporation?: string | null };

export interface GovPrefs {
  new_match: boolean;
  opens: boolean;
  deadline: boolean;
  rule_change: boolean;
  unavailable: boolean;
  reminder: boolean;
  channel_in_app: boolean;
  channel_email: boolean;
  paused_until: string | null;
  frequency: 'immediate' | 'daily' | 'weekly';
  reminder_days: number[];
}

async function rpc<T>(db: Db, fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  const { data, error } = await db.rpc(fn, args);
  return error ? failFrom(error) : ok(data as T);
}

export const GOV_PAGE_SIZE = 30;

export const listGovProgrammes = (db: Db, p: { fundingType?: string | null; category?: string | null; q?: string; offset?: number; limit?: number } = {}) =>
  rpc<GovProgrammeRow[]>(db, 'gov_list_programmes', {
    p_funding_type: p.fundingType || null,
    p_query: p.q?.trim() || null,
    p_limit: p.limit ?? GOV_PAGE_SIZE,
    p_offset: p.offset ?? 0,
    p_category: p.category || null,
  });

/** Read all catalogue pages for views that filter and rank programmes in memory. */
export async function listAllGovProgrammes(db: Db, p: { category?: string | null; q?: string } = {}): Promise<Result<GovProgrammeRow[]>> {
  const programmes: GovProgrammeRow[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await listGovProgrammes(db, { ...p, limit: 100, offset });
    if (!page.ok) return page;
    programmes.push(...page.data);
    if (page.data.length < 100) break;
  }
  return ok(programmes);
}

export const getGovProgramme = (db: Db, slug: string) => rpc<GovProgrammeDetail>(db, 'gov_get_programme', { p_slug: slug });
export const getPublicGovProgramme = (db: Db, slug: string) => rpc<PublicGovProgramme[]>(db, 'gov_public_programme', { p_slug: slug });
export const listPublicGovProgrammes = (db: Db, p: { limit?: number; offset?: number } = {}) =>
  rpc<PublicGovProgramme[]>(db, 'gov_list_public_programmes', { p_limit: p.limit ?? 100, p_offset: p.offset ?? 0 });
export const getGovProfile = (db: Db, org: string) => rpc<GovProfile>(db, 'gov_get_profile', { p_org: org });
/**
 * The assistance answers, with anything the business already told INOK in its profile filled in where the answer is
 * missing (category, state, registration), so nobody is asked the same question twice.
 */
export async function getMatchProfile(db: Db, org: string): Promise<Result<GovProfile>> {
  const [res, biz] = await Promise.all([
    getGovProfile(db, org),
    db.from('business_profiles').select('state, registration_status, business_categories!business_profiles_category_id_fkey(slug)').eq('org_id', org).maybeSingle(),
  ]);
  if (!res.ok || !biz.data) return res;
  const category = (biz.data.business_categories as unknown as { slug: string } | null)?.slug;
  return ok(withBusinessFacts(res.data, { state: biz.data.state, registration_status: biz.data.registration_status, category: category ?? null }));
}
export const saveGovProfile = (db: Db, org: string, data: Record<string, unknown>, expectedVersion: number) =>
  rpc<number>(db, 'gov_save_profile', { p_org: org, p_data: data, p_expected_version: expectedVersion });
export const saveGovProgramme = (db: Db, org: string, programme: string) => rpc<null>(db, 'gov_save_programme', { p_org: org, p_programme: programme });
export const unsaveGovProgramme = (db: Db, org: string, programme: string) => rpc<null>(db, 'gov_unsave_programme', { p_org: org, p_programme: programme });
export const updateGovTracking = (db: Db, org: string, programme: string, data: Record<string, unknown>, expectedVersion: number) =>
  rpc<number>(db, 'gov_update_tracking', { p_org: org, p_programme: programme, p_data: data, p_expected_version: expectedVersion });
/** Account-level bookmarks: no business needed. */
export interface GovSavedMeRow {
  programme_id: string;
  slug: string;
  name: string;
  agency_name: string;
  funding_type: string | null;
  application_status: 'open' | 'closed' | 'upcoming' | 'unknown';
  closes_on: string | null;
  last_checked_at: string | null;
  last_verified_at: string | null;
  is_stale: boolean;
  saved_at: string;
}
export const saveMyGovProgramme = (db: Db, programme: string) => rpc<null>(db, 'gov_save_programme_me', { p_programme: programme });
export const unsaveMyGovProgramme = (db: Db, programme: string) => rpc<null>(db, 'gov_unsave_programme_me', { p_programme: programme });
export const listMyGovSaved = (db: Db) => rpc<GovSavedMeRow[]>(db, 'gov_list_saved_me');
export const listGovSaved = (db: Db, org: string) => rpc<GovSavedRow[]>(db, 'gov_list_saved', { p_org: org });
export const getGovPrefs = (db: Db) => rpc<GovPrefs>(db, 'gov_get_prefs');
export const setGovPrefs = (db: Db, data: Record<string, unknown>) => rpc<null>(db, 'gov_set_prefs', { p_data: data });

// Staff
export const decideGovProposal = (db: Db, proposal: string, decision: 'approve' | 'reject' | 'needs_info', reason: string, expectedStatus: 'pending' | 'needs_info' = 'pending') =>
  rpc<string | null>(db, 'gov_decide_proposal', { p_proposal: proposal, p_decision: decision, p_reason: reason, p_expected_status: expectedStatus });
export const setGovProgrammeState = (db: Db, programme: string, state: 'published' | 'paused' | 'archived', reason: string) =>
  rpc<null>(db, 'gov_set_programme_state', { p_programme: programme, p_state: state, p_reason: reason });
export const confirmGovProgramme = (db: Db, programme: string, reason: string) =>
  rpc<null>(db, 'gov_confirm_programme', { p_programme: programme, p_reason: reason });
export const setGovSetting = (db: Db, key: string, enabled: boolean, reason: string) => rpc<null>(db, 'gov_set_setting', { p_key: key, p_enabled: enabled, p_reason: reason });
export const proposeGovManual = (db: Db, source: string, programme: string | null, candidate: Record<string, unknown>, reason: string) =>
  rpc<string>(db, 'gov_propose_manual', { p_source: source, p_programme: programme, p_candidate: candidate, p_reason: reason });
export const reviewGovPageChange = (db: Db, change: string, status: 'reviewed' | 'dismissed', note: string) =>
  rpc<null>(db, 'gov_review_page_change', { p_change: change, p_status: status, p_note: note });
export const proposeGovSourceChange = (db: Db, source: string, change: Record<string, unknown>, reason: string) =>
  rpc<string>(db, 'gov_propose_source_change', { p_source: source, p_change: change, p_reason: reason });
export const decideGovSourceChange = (db: Db, change: string, approve: boolean, reason: string) =>
  rpc<null>(db, 'gov_decide_source_change', { p_change: change, p_approve: approve, p_reason: reason });
export const registerGovSource = (db: Db, a: { agencyCode: string; agencyName: string; domain: string; name: string; type: string; adapter: string; hosts: string[]; urls: string[]; method: string; restrictions: string | null }) =>
  rpc<string>(db, 'gov_register_source', { p_agency_code: a.agencyCode, p_agency_name: a.agencyName, p_domain: a.domain, p_name: a.name, p_type: a.type, p_adapter: a.adapter, p_hosts: a.hosts, p_urls: a.urls, p_method: a.method, p_restrictions: a.restrictions });
export const requestGovRecheck = (db: Db, source: string, reason: string) => rpc<number>(db, 'gov_request_recheck', { p_source: source, p_reason: reason });
