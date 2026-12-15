import type { OrgType } from '@/lib/permissions';

/** Where a person goes right after creating their details. A buyer goes to Home: they never have to create a business. */
export function afterCreatePath(type: OrgType, locale: string, orgId: string): string {
  if (type === 'business') return `/${locale}/orgs/${orgId}/business/quickstart`;
  if (type === 'partner') return `/${locale}/orgs/${orgId}/partner`;
  return `/${locale}`;
}

/**
 * Where a sign-in with no return page goes. The sign-up intent is only a routing hint (it grants nothing): someone who came to list a
 * business and has no details at all is taken to that form. Anyone with details, or without that intent, goes to Home.
 */
export function afterSignInPath(intent: unknown, membershipCount: number, locale: string): string {
  return intent === 'sell' && membershipCount === 0 ? `/${locale}/orgs/new?purpose=sell` : `/${locale}`;
}
