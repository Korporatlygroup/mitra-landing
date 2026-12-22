import '@/components/opportunities/opportunities.css';
import { TypePhoto } from '@/components/opportunities/parts';
import type { PublicOpportunityType } from '@/lib/public-opportunity';
import { programmeType } from '@/lib/public-opportunity';
import { programmePhotoKey } from '@/lib/programme-photo-map';

/**
 * The picture of a programme or opportunity on every member surface (cards, saved list, finder, related, home and the detail hero).
 * It is the same picture the public page of that record uses: topic first (from the record's own words), then its type, stable for the
 * record's address. Always an illustrative licensed photograph (credits in public/opportunity-photos/credits.json), never the agency's own.
 */
export function mediaType(kind: string, fundingType?: string | null): PublicOpportunityType {
  if (fundingType !== undefined) return programmeType(fundingType);
  return (['grant', 'financing', 'training', 'event', 'tender', 'resource', 'announcement'].includes(kind) ? kind : 'resource') as PublicOpportunityType;
}

export default function ProgrammeMedia({ type, path, title, summary, provider, locale, eager }: { type: PublicOpportunityType; path: string; title: string; summary?: string | null; provider?: string | null; locale: string; eager?: boolean }) {
  return <TypePhoto type={type} seed={path} photoKey={programmePhotoKey(path)} text={[title, summary, provider].join(' ')} locale={locale} eager={eager} />;
}
