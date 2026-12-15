import { getRolePermissions } from './services/orgs';
import { requireSession } from './session';

/**
 * Gate for government content administration. Other administrative routes retain their MFA gate.
 * The flags are UI hints so a person only sees what they may use: the database enforces every permission again.
 */
export async function requireGovAdmin(locale: string, path: string) {
  const researchPublication = path.startsWith('/admin/business-help/research');
  const session = await requireSession({ locale, path, requireMfaIfNeeded: !researchPublication });
  const mine = session.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(session.supabase, mine.role) : new Set<string>();
  return {
    session,
    canView: perms.has('gov:view'),
    canReview: perms.has('gov:review'),
    canPublish: perms.has('gov:publish'),
    canSources: perms.has('gov:source_admin'),
  };
}
export type GovAdminContext = Awaited<ReturnType<typeof requireGovAdmin>>;
