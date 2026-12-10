# Opportunity matching: technical handover (branch `feature/opportunity-matching`, not merged, not deployed)

## What changed
- Migration `20260701000240_opportunity_matching.sql` (additive). Business needs on `gov_assistance_profiles` (interests, amount, industries, target markets, year, online selling, memberships, halal, capital, turnover, country; community also accepts `bumiputera`). New optional keys in the programme version data (opportunity type, funding purposes, markets, event location, repayment, rate, fees, eligible and provider country, published date). New rule fields (maximum years, minimum paid-up capital, maximum turnover, halal). A grant marked repayable is refused. `gov_list_programmes` returns an extra `attrs` column.
- `src/lib/gov-matching.ts`: eligibility. New label `requirements_not_documented` for verified programmes with no checkable condition.
- `src/lib/gov-relevance.ts`: relevance and ranking (matches / alternative / none, with reason codes).
- Pages: `/business-help` (All opportunities, Recommended for me, filters), needs form, programme card and detail, admin entry form.
- `server/services/gov.ts` `getMatchProfile`: category, state and registration already on the business profile are reused.
- Texts: `messages/match/{en,ms,ta}.json`. Bahasa Melayu and Tamil need fluent review.
- `scripts/opportunity-candidates.mjs`: converts research records into review candidates offline. It publishes nothing.

## Matching logic
Eligibility compares only published, quoted rules. Unknown answers are never treated as met. Money (grant, subsidy, financing) is a match only when the provider states the purpose the business asked for; otherwise it is an alternative labelled "the provider has not said". Programmes for other industries or states, closed programmes and failed requirements are not recommended. Programmes without an industry or state limit stay visible to everyone.

## Publication workflow
One administrator proposes (admin, Add a programme, or `gov_submit_candidate`), a different administrator approves, with publishing enabled. Production currently has one staff membership, so nothing new can be published there until a second administrator exists.

## Information refresh
See `../opportunity-research/source-register.md`. Cadence proposed: weekly discovery, fortnightly review of published items. Scheduled fetching is **not** enabled for the manual sources, so the catalogue does not update itself. No AI is used for matching or extraction in the product.

## Deploy and rollback
1. Back up production, apply migration 000240 (and 000241 from `fix/quotation-flow`), then deploy the Worker. Each needs the owner's approval.
2. Rollback: redeploy the previous Worker. The old application ignores the added columns and values, so the migration can stay.

## Remaining dependencies
Second administrator; named catalogue owner; SME Corp, SME Bank, EXIM and chamber sources checked by hand; fluent language review; external UAT participants; escrow partner.

## Acceptance evidence
`docs/acceptance/` holds the report (PDF, DOCX), traceability matrix and test workbook. Both branches were tested together on a local integration branch `test/matching-quotation-integration`: unit and integration 1,240 passed, database 2,526 passed, browser 475 (472 on the full run, the other 3 on rerun).
