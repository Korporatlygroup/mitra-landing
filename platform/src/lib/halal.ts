import type { HalalDeclaration } from '@/server/services/directory';

/** A stored halal answer as the public page would show it (null when nothing was declared). Used by the owner and reviewer previews. */
export function halalOf(h: { status: string; issuer: string | null; cert_ref: string | null; expiry: string | null } | null | undefined): HalalDeclaration | null {
  if (!h || h.status === 'not_provided') return null;
  return { status: h.status as HalalDeclaration['status'], issuer: h.issuer, cert_ref: h.cert_ref, expiry: h.expiry, expired: Boolean(h.expiry && h.expiry < new Date().toISOString().slice(0, 10)) };
}

export type HalalChip = 'halal' | 'non_halal' | 'some_halal' | 'some_non_halal' | 'unspecified';

/**
 * What a business card says about halal, from public information only: the business's own declaration, then what its live
 * products declare. Every value is self-declared. A food business that said nothing is "unspecified", never "non-halal";
 * a declared certificate whose date has passed shows nothing.
 */
export function halalChips(l: {
  halal?: { status: string; expired: boolean } | null;
  product_halal?: boolean;
  product_non_halal?: boolean;
  category?: { halal_applicable?: boolean } | null;
  categories?: { halal_applicable?: boolean }[];
}): HalalChip[] {
  const declared = l.halal && !l.halal.expired ? (l.halal.status === 'not_halal' ? 'non_halal' : 'halal') : null;
  const chips: HalalChip[] = declared ? [declared] : [];
  if (l.product_halal && declared !== 'halal') chips.push('some_halal');
  if (l.product_non_halal && declared !== 'non_halal') chips.push('some_non_halal');
  if (chips.length === 0 && !l.halal && [...(l.categories ?? []), l.category].some((c) => c?.halal_applicable)) chips.push('unspecified');
  return chips;
}
