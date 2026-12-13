import type { Metadata } from 'next';
import { getLegalContent } from '@/content/legal';
import { fillDocument, type LegalSlug } from '@/lib/legal';

/** Page title and description from the document itself. */
export function legalMetadata(locale: string, slug: LegalSlug): Metadata {
  const doc = fillDocument(getLegalContent(locale, slug));
  return { title: doc.title, description: doc.intro.slice(0, 160) };
}
