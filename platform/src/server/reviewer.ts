import { getRolePermissions } from './services/orgs';
import { requireSession } from './session';

/** Gate for /admin/verification/*: signed in, aal2 (requireSession enforces it for admin roles), reviewer permissions. */
export async function requireReviewer(locale: string, path: string) {
  const session = await requireSession({ locale, path });
  const mine = session.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(session.supabase, mine.role) : new Set<string>();
  return {
    session,
    canReview: perms.has('verification:review'),
    canDecide: perms.has('verification:decide'),
  };
}

/** Gate for /admin/support: MITRA staff who handle Help & Feedback tickets. The database checks again on every call. */
export async function requireSupportStaff(locale: string, path: string) {
  const session = await requireSession({ locale, path });
  const mine = session.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(session.supabase, mine.role) : new Set<string>();
  return { session, allowed: perms.has('support:manage') };
}

/** Gate for /admin/listings and /admin/reports: MITRA staff with listing or request moderation permissions. */
export async function requireModerator(locale: string, path: string) {
  const session = await requireSession({ locale, path });
  const mine = session.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(session.supabase, mine.role) : new Set<string>();
  return { session, canReviewListings: perms.has('listing:review'), canModerateRequests: perms.has('request:moderate'), canReadVerification: perms.has('verification:review') };
}
