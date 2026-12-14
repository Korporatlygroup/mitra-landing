/** Non-secret environment access. The service key is NOT read here (only in src/server/privileged.ts). */

export function getSiteUrl(): string {
  const v = process.env.SITE_URL;
  if (v) return v.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SITE_URL is not configured');
  }
  return 'http://127.0.0.1:3000';
}

/**
 * The public INOK website (the landing page at inok.my), where "leave the app" links go. MAIN_SITE_URL overrides it for another
 * environment; an empty or non-web value falls back, so a bad setting can never produce a broken or script link.
 */
export function getMainSiteUrl(): string {
  const v = (process.env.MAIN_SITE_URL ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/i.test(v) ? v : 'https://inok.my';
}

export function getSupabaseUrl(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured');
  return v;
}

export function getSupabasePublishableKey(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!v) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not configured');
  return v;
}
