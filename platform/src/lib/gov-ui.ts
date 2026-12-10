import { z } from 'zod';
import type { OrgMembership } from './buyer-orgs';
import { INTERESTS, MARKETS } from './gov-relevance';

export const HALAL = ['certified', 'applying', 'not_certified', 'not_applicable'] as const;
export const INDUSTRIES = ['food-beverage', 'retail-shop', 'tailoring-apparel', 'beauty-wellness', 'home-services', 'education-training', 'tech-digital', 'manufacturing', 'agriculture', 'transport-logistics', 'events-hospitality', 'professional-services'] as const;

export const ONLINE_PRESENCE = ['website', 'social_media', 'marketplace', 'none'] as const;
export const SELLING_PLATFORMS = ['own_website', 'shopee', 'lazada', 'tiktok_shop', 'facebook', 'instagram', 'whatsapp', 'food_delivery', 'other'] as const;
export const CHAMBERS = ['maicci', 'acccim', 'dpmm', 'micci', 'nccim', 'fmm', 'sme_association', 'other', 'none'] as const;

export const GOV_NEEDS = ['financing', 'grant', 'training', 'growth'] as const;
export type GovNeed = (typeof GOV_NEEDS)[number];

/** Which published funding types answer a declared need (mirrors the database mapping for new-match notices). */
export const NEED_TO_FUNDING: Record<GovNeed, string[] | null> = {
  financing: ['financing'],
  grant: ['grant', 'subsidy'],
  training: ['training'],
  growth: null, // everything else, shown unfiltered
};

export const parseNeed = (v: unknown): GovNeed | null => (typeof v === 'string' && (GOV_NEEDS as readonly string[]).includes(v) ? (v as GovNeed) : null);

/** Business organisations the user may answer for (owner, manager, staff). A UI hint only: the database decides. */
export function eligibleAssistOrgs<T extends OrgMembership>(memberships: T[]): T[] {
  return memberships.filter((m) => m.org.type === 'business' && m.org.status === 'active' && ['owner', 'manager', 'staff'].includes(m.role));
}

export const formatRm = (v: string | null | undefined): string => {
  if (!v) return '';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-MY', { maximumFractionDigits: 2 }) : v;
};

const optInt = (min: number, max: number) =>
  z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(min).max(max).optional());
const optEnum = <T extends [string, ...string[]]>(vals: T) => z.preprocess((v) => (v === '' || v == null ? undefined : v), z.enum(vals).optional());

export const TRACKING_STATUSES = ['interested', 'preparing', 'ready_to_apply', 'applied_externally', 'awaiting_decision', 'outcome_recorded', 'not_interested'] as const;

export const govProfileSchema = z.object({
  orgId: z.uuid(),
  version: z.coerce.number().int().min(0),
  need: z.preprocess((v) => (v === '' ? undefined : v), z.enum(GOV_NEEDS).optional()),
  business_size: optEnum(['micro', 'small', 'medium']),
  employees: optInt(0, 100000),
  years_operating: optInt(0, 200),
  registration: optEnum(['registered', 'licensed', 'none']),
  state: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(60).optional()),
  community: optEnum(['indian', 'bumiputera', 'other', 'prefer_not']),
  citizenship: optEnum(['malaysian', 'other', 'prefer_not']),
  owner_age: optInt(16, 100),
  interests: z.array(z.enum(INTERESTS)).default([]),
  industries: z.array(z.enum(INDUSTRIES)).max(3).default([]),
  target_markets: z.array(z.enum(MARKETS)).default([]),
  funding_amount: optInt(0, 100000000),
  year_established: optInt(1900, 2100),
  incorporated_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  state_of_incorporation: z.string().trim().max(40).optional(),
  country_of_incorporation: optEnum([...MARKETS]),
  sells_online: optEnum(['yes', 'no']),
  online_platforms: z.string().trim().max(200).optional(),
  memberships_note: z.string().trim().max(200).optional(),
  halal: optEnum([...HALAL]),
  online_presence: z.array(z.enum(ONLINE_PRESENCE)).default([]),
  selling_platforms: z.array(z.enum(SELLING_PLATFORMS)).default([]),
  chambers: z.array(z.enum(CHAMBERS)).default([]),
  paid_up_capital: optInt(0, 2000000000),
  annual_turnover: optInt(0, 2000000000),
});

export const govTrackingSchema = z.object({
  orgId: z.uuid(),
  programmeId: z.uuid(),
  version: z.coerce.number().int().min(1),
  markSeen: z.preprocess((v) => v === 'on', z.boolean()),
  tracking_status: z.enum(TRACKING_STATUSES),
  note: z.string().max(500).optional(),
  applied_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  outcome: optEnum(['approved', 'declined', 'withdrawn', 'other']),
  reminder_on: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
});

export const REMINDER_DAY_CHOICES = [14, 7, 3, 1] as const;

export const govSaveSchema = z.object({ orgId: z.uuid(), programmeId: z.uuid() });

export const govPrefsSchema = z.object({
  paused_until: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  frequency: z.enum(['immediate', 'daily', 'weekly']),
});

/** Only the programme's own application link, and only https: anything else is never rendered as a link. */
export function safeHttpsUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The text's language, guessed from common function words, so original agency wording is marked with the right lang attribute and label. */
export function textLang(text: string | null | undefined): 'ms' | 'en' {
  const words = (text ?? '').toLowerCase().match(/[a-z]+/g) ?? [];
  const ms = new Set(['dan', 'yang', 'untuk', 'atau', 'dengan', 'adalah', 'bagi', 'dalam', 'kepada', 'perniagaan', 'syarat', 'pinjaman', 'warganegara']);
  const hits = words.filter((w) => ms.has(w)).length;
  return hits >= 2 || (words.length > 0 && hits / words.length > 0.08) ? 'ms' : 'en';
}

/** True when the timestamp lies within the last N days. */
export const isRecent = (iso: string | null | undefined, days: number, now: Date = new Date()): boolean => {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && now.getTime() - t >= 0 && now.getTime() - t <= days * 86_400_000;
};
