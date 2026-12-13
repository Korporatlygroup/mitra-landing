import type { HalalDeclaration } from '@/server/services/directory';

/** A stored halal answer as the public page would show it (null when nothing was declared). Used by the owner and reviewer previews. */
export function halalOf(h: { status: string; issuer: string | null; cert_ref: string | null; expiry: string | null } | null | undefined): HalalDeclaration | null {
  if (!h || h.status === 'not_provided') return null;
  return { status: h.status as HalalDeclaration['status'], issuer: h.issuer, cert_ref: h.cert_ref, expiry: h.expiry, expired: Boolean(h.expiry && h.expiry < new Date().toISOString().slice(0, 10)) };
}
