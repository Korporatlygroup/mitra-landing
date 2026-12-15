import { needsReplacement, type ScanState } from './scan-status';

export const MAX_CLAIM_DOCUMENTS = 5;

interface Candidate extends ScanState { id: string; created_at: string }

/**
 * The files that go with a submission. The first submission sends every usable file, so that too many is reported to the owner.
 * A resubmission (after a request for information or a rejection) sends the files added since the last submission first, then the
 * most recent earlier ones, at most 5 in all. Files left out stay in the review history of the version they were sent with, and
 * can still be seen there; nothing is deleted.
 */
export function pickSubmission(docs: Candidate[], claim: { version: number; submitted_at: string | null } | undefined): Candidate[] {
  const usable = docs.filter((d) => !needsReplacement(d));
  if (!claim || claim.version === 0 || usable.length <= MAX_CLAIM_DOCUMENTS) return usable;
  const since = claim.submitted_at ? Date.parse(claim.submitted_at) : 0;
  const added = usable.filter((d) => Date.parse(d.created_at) > since);
  const earlier = usable.filter((d) => Date.parse(d.created_at) <= since);
  const newestFirst = (a: Candidate, b: Candidate) => Date.parse(b.created_at) - Date.parse(a.created_at);
  return [...added.sort(newestFirst), ...earlier.sort(newestFirst)].slice(0, MAX_CLAIM_DOCUMENTS);
}
