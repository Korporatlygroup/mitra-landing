/**
 * Legal policy configuration. The documents hold only customer-facing text. Approval records, open decisions and drafting notes
 * live in docs/legal/, never in the content. Nothing about the operator is invented: add verified details here when supplied.
 * A change to what users agree to also needs CONSENT_VERSION (src/lib/consent.ts) and private.current_consent_version()
 * to be bumped together in a migration, so existing users are asked to accept again.
 */
export const LEGAL_UPDATED = '2026-12-13';
/** The contact address published on inok.my. */
export const LEGAL_CONTACT = 'tech@korporatlygroup.com';

export const LEGAL_DOCS = ['privacy', 'terms', 'marketplace-policy', 'cookies', 'government-disclaimer', 'complaints'] as const;
export type LegalSlug = (typeof LEGAL_DOCS)[number];

export type Block = { p: string } | { ul: string[] } | { table: { head: string[]; rows: string[][] } };
export interface LegalSection {
  id: string;
  /** Without a number: the page numbers sections itself. */
  title: string;
  blocks: Block[];
}
export interface LegalDocument {
  title: string;
  intro: string;
  sections: LegalSection[];
}

/** Replaces {contact} with the published contact address. */
export function fillDocument(doc: LegalDocument): LegalDocument {
  const t = (s: string) => s.replaceAll('{contact}', LEGAL_CONTACT);
  const f = (b: Block): Block =>
    'p' in b ? { p: t(b.p) }
    : 'ul' in b ? { ul: b.ul.map(t) }
    : { table: { head: b.table.head, rows: b.table.rows.map((r) => r.map(t)) } };
  return { title: doc.title, intro: t(doc.intro), sections: doc.sections.map((s) => ({ ...s, blocks: s.blocks.map(f) })) };
}
