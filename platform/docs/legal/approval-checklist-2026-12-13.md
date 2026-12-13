# Legal pages: release record and approval checklist (2026-12-13)

Internal. Nothing in this file is shown to customers. Not legal advice; no lawyer has reviewed the texts.

## What changes
Six documents rewritten in English, Bahasa Melayu and Tamil; drafting notes, placeholders, SSM references and infrastructure detail
removed; new page layout with numbered contents, current-section highlight and tables that become cards on phones.
Consent version is **unchanged** (`2026-07`). No database change.

## Approving the release means
Publishing these texts as INOK's current documents, dated 13 December 2026, without a draft banner, and letting search engines index them.

## Decisions still open (owner / counsel)
| # | Decision | What the published text does today |
|---|---|---|
| 1 | Legal name, registration number and address of the operator | Refers to "the operator of the INOK website and application". PDPA and trade rules are likely to require the legal identity. |
| 2 | Contact address | Uses tech@korporatlygroup.com, the address published on inok.my. Confirm it is monitored. |
| 3 | Minimum age | States 18. |
| 4 | Limitation of liability and disputes clauses | General wording that keeps mandatory rights. No cap, no arbitration clause. |
| 5 | Retention periods | Describes criteria; only the 3-year marketplace record rule is a fixed period. Set fixed periods when approved. |
| 6 | Cross-border transfer assessment and processor terms (Supabase, Cloudflare, Resend) | States where data is processed. Assessment not done. |
| 7 | Whether the 2024 Trade Transaction Regulations apply to INOK | Applies them to sellers "to whom" they apply. |
| 8 | Ask existing users to accept again? | Not done. If yes, bump `CONSENT_VERSION` and `private.current_consent_version()` together. |
| 9 | Human review of the Malay and Tamil translations | Not done. |
| 10 | Data Protection Officer and data controller registration | Not mentioned. See the applicability matrix, rows 5 and 9. |

Legal references rest on `legal-applicability-matrix.md` (2026-11-16); they were not researched again for this release, and several rows there are unverified (including the 21-day access period and the national-language notice rule).

## Operational gaps the texts do not claim away
No automatic database backups; no malware scanner; account deletion is handled by staff; no dispute-resolution workflow.

## Data and provider audit (checked against code and schema)
Stored: account, organisation, business, listing, document, enquiry, quotation, agreement, sourcing, assistance, preference and audit records.
Processors: Supabase (database, sign-in, files; Tokyo), Cloudflare (hosting), Resend (email). Embedded video: YouTube no-cookie, on click.
Fonts are served from our own domain. No analytics or advertising scripts.

## Cookie and browser storage inventory
Cookies: `sb-*-auth-token`, `sb-*-auth-token-code-verifier`, `NEXT_LOCALE`, `inok_org` (90 days), `inok_sb` (1 year).
Local storage: `inok.board.view`, `inok.deals.details`, `inok-checklist-*`. Session storage: `mitra.catalogue.compare.v1`. inok.my sets none.

## Not covered
inok.my footer does not link to the policies. Signed-in views of the legal pages were not screenshotted (the page is identical apart from the header).

## Verification (local only)
Unit 1181/1181; typecheck clean; lint 0 errors; legal and accessibility browser tests passed on desktop and phone;
6 documents x 3 languages at 375, 390, 768, 1024, 1440 and 1920 px with no sideways scroll, clipped cell or console error.

## Rollback
Redeploy Worker `f555cd3d-a6ce-40a9-807b-a3a02b02a4ef`.
