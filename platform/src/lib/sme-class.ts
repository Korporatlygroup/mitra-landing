/**
 * Turnover-based SME classification (SME Corp. Malaysia SME definition, sales turnover test only).
 *
 *   Manufacturing:               Micro < RM300,000 · Small RM300,000 to < RM15 million · Medium RM15 million to RM50 million
 *   Services and other sectors:  Micro < RM300,000 · Small RM300,000 to < RM3 million  · Medium RM3 million to RM20 million
 *
 * The official definition also considers full-time employees (either test qualifies). INOK does not collect a verified employee
 * count, so this is a turnover-only indication and must always be labelled "turnover-based classification". A turnover above the
 * Medium ceiling is NOT an SME on this test ("above"). It is display help only: it never feeds eligibility, matching or scoring.
 * Version note: the figures are the SME Corp definition endorsed by NSDC in 2013 and restated on its SME Definition page and in the
 * Sept 2020 guideline. The official site and PDFs return 403 to automated fetch, so this was confirmed from search extracts only: re-check
 * on the live page before release. (A RM25 million / 150 employee figure in the 2020 PDF is for manufacturing-related services, not used here.)
 * Source: https://smecorp.gov.my/index.php/en/policies/2020-02-11-08-01-24/sme-definition
 */
export type SmeSector = 'manufacturing' | 'services';
export type SmeClass = 'micro' | 'small' | 'medium' | 'above';

export const SME_MICRO_MAX = 300_000; // exclusive
export const SME_THRESHOLDS: Record<SmeSector, { smallMax: number; mediumMax: number }> = {
  manufacturing: { smallMax: 15_000_000, mediumMax: 50_000_000 }, // small exclusive, medium inclusive
  services: { smallMax: 3_000_000, mediumMax: 20_000_000 },
};

/** Returns null when the turnover is missing, negative or not a number (never guess). Amounts are whole ringgit per year. */
export function classifyByTurnover(turnover: number | null | undefined, sector: SmeSector): SmeClass | null {
  if (turnover == null || typeof turnover !== 'number' || !Number.isFinite(turnover) || turnover < 0) return null;
  const th = SME_THRESHOLDS[sector];
  if (turnover < SME_MICRO_MAX) return 'micro';
  if (turnover < th.smallMax) return 'small';
  if (turnover <= th.mediumMax) return 'medium';
  return 'above';
}

/** Manufacturing thresholds apply to the manufacturing activity; every other activity uses the services and other sectors row. */
export function smeSectorOf(industries: readonly string[] | null | undefined): SmeSector {
  return (industries ?? []).some((i) => i === 'manufacturing' || i === 'food-manufacturing') ? 'manufacturing' : 'services';
}
