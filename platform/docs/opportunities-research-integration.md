# Opportunity research intake — 15 December 2026

## Scope and baseline

Branch `codex/government-opportunities-hub` now includes `origin/release/inok-final` at `50d8cfe`, with migration 273. The older `main` branch is the Astro landing site. This work uses migration 290. No concurrent collision appeared in the fetched remote history, but Claude has not confirmed migration numbering directly.

The ZIP's `SHA256SUMS` matched every extracted file. `START_HERE.md`, `03_integration/IMPLEMENT.md`, the assistance handover, seven-page PDF, 14-sheet workbook, offline preview and canonical datasets were inspected. The package's offline routing test passed. The GitHub repository is public, so the private research ZIP and its raw datasets are deliberately kept outside Git. The importer reads the ZIP from `OPPORTUNITY_PACKAGE_ZIP` at runtime; retain the original ZIP in controlled storage for repeat imports and audit.

| Collection | Received | Private intake | Published | Awaiting independent verification |
| --- | ---: | ---: | ---: | ---: |
| Assistance programmes | 136 | 136 | 0 | 136 |
| Dated events | 57 | 57 | 0 | 57 |
| Tenders | 3 | 3 | 0 | 3 |
| Business resources | 15 | 15 | 0 | 15 |
| Announcements | 18 | 18 | 0 | 18 |
| Watchlist leads | 20 | 20 | 0 | 20 |
| Eligibility rules | 750 | 750 | 0 approved | 750 |
| External actions | 99 | 99 | 0 approved | 99 |
| Source rows | 1,195 | 1,195 | n/a | n/a |

The 211 main records are the first four rows. Every private research row carries a disposition and a reason. Zero records were classified as duplicate or rejected in the isolated database: it contains no existing programme catalogue. This is **not** evidence that the release branch's live database has no duplicates. The importer reports exact-name overlaps against any existing `gov_programmes` rows it can see; manual agency, cycle and variant reconciliation is still required.

## Implementation and maintenance

1. Apply migration `20260701000290_opportunity_research.sql` to a **fresh isolated local** Supabase stack. Do not use the shared 54421–54429 stack or hosted staging for this step.
2. Set `OPPORTUNITY_PACKAGE_ZIP` to the absolute path of the private ZIP. From `platform`, run `node scripts/import-opportunity-research.mjs --validate` first. It checks the ZIP's SHA-256 manifest, identities, orphan rules and actions, dates, HTTPS source URLs, source/action URL agreement and the package's unapproved flags.
3. Set `OPPORTUNITY_DATABASE_URL` to the isolated localhost Postgres URL and run the importer. It refuses remote hosts. A second run must insert zero rows. A changed snapshot under the same release ID fails rather than overwriting decisions. Use a new release ID and a reviewed diff for later snapshots.
4. Administrators review records at `/[locale]/admin/business-help/research`. A `gov:review` user verifies evidence; a different `gov:publish` user can publish a verified event, tender, resource or announcement with an expiry date. A separate reviewer approves each action link. Decisions are audited. Programme publication remains in the existing government proposal/version workflow; this intake cannot bypass it.
   A verified programme now links to the Navigator manual proposal form with its official name, description and source URL prefilled. A reviewer must select the registered source, reconcile duplicates, confirm all fields and propose it; a different publisher then approves it. Research rules are visible in the queue and deliberately excluded from the prefill.
5. Signed-in users can discover approved events, tenders, resources and announcements at `/[locale]/business-help/opportunities`. The projection hides raw notes, source registers and watchlist items. Expired tenders and past events are excluded. Only independently approved, current HTTPS actions appear. The existing government navigator remains the programme discovery route.
6. Recheck official sources before approval, on material change, daily near deadlines and at least fortnightly otherwise. Disable an affected action on sellout, cancellation, redirect change or stale form. Never turn a general homepage into a registration button. A publication review date is mandatory.

## Verification performed

- Fresh isolated Supabase migration applied successfully. Import 1: 249 research rows, 750 rules, 99 actions and 1,195 sources. Import 2: zero inserts.
- `supabase test db`: 49 files, 2,815 assertions passed on a fresh isolated stack after updating the strict RPC/table allowlist. The new test covers anonymous denial, ordinary-user raw-data denial, reviewed projection and action visibility, refusal of an ordinary user's review call, separate reviewer requirements, and held record/action rejection.
- `npm run test:unit`: 65 files, 1,232 tests passed. `npm run test:integration`: 22 files and 188 tests passed; one file and 15 tests skipped by the existing suite. `npm run typecheck`, `npm run lint` (22 existing warnings, no errors), and `npm run build` passed.
- After merging the newer release branch, `npm run typecheck` and `npm run test:unit` passed again (66 files, 1,252 tests). The private-package structural rule audit passed all 750 rules: 631 cite an official source, 111 cite indexed evidence, and 8 remain unresolved. Of the 750, 55 have fields and operators compatible with the current matcher; 400 need a new input or adapter, 275 require reviewer assessment, and 20 are preferences. Compatibility is not approval: zero are enabled for matching. The audit script is `scripts/audit-opportunity-rules.py` and prints aggregate results without copying the private data into Git.
- The post-merge lint run passed with 22 pre-existing warnings. The post-merge integration run could not execute: its setup requires `http://127.0.0.1:54421`, which is the shared stack that must not be reset or modified. All 23 suites failed in setup with zero tests executed. A new isolated stack and URL override are still required. Post-merge database, build and desktop/mobile E2E runs have not completed.
- Independent official-source spot checks confirmed the BNM SRF FAQ, MIDA green incentive and JS-SEZ guidelines, SJPP GGSM4, BPMB Bumiputera programme, two MATTA 2027 events, IMTEX 2027, two Ministry of Education tender notices, the MITI Malaysia–India FTA page, SSM company information, and the 2027 budget speech. These checks do **not** validate every field of every associated record. The ePerolehan supplier-registration page returned placeholder text and must remain held. No record was changed to verified or published without a corresponding authenticated administrative review.
- The package's offline link-routing test passed. Two representative live destinations could not be verified automatically: MIFF showed a browser challenge and ePerolehan was inaccessible through the research browser. HTTP success alone would not establish the correct form, role or year.
- The full Playwright run was started with `E2E_NO_RESET=1` against isolated local ports 63421–63425. Its first attempt stopped in global setup because Supabase's email confirmation callback still targeted port 3000 while the test server used 33400. A rerun on port 3000 passed global setup and progressed through authentication, invitations and admin MFA on mobile. The run was stopped before the 82-spec, two-viewport suite finished because publication and live-link verification remain release blockers. **Do not treat this as an E2E pass.** Eight generated replacements for existing QA screenshots were backed up outside Git at `C:\Users\User\.codex\worktrees\government-opportunities\e2e-screenshot-backup`; tracked screenshots were restored to their prior contents.

## Release blockers and integration dependencies

- No official-source content or all 99 live action destinations has been independently verified. All 211 main records and 18 announcements remain private. Publishing requires the two-person review workflow and fresh evidence. All 750 rules remain outside the live matcher until each accepted rule has an exact quote, field mapping, route logic and separate approval.
- The 136 assistance records are staged, not converted into the existing `gov_change_proposals` and immutable programme versions. Approved programme import and duplicate-cycle reconciliation still need implementation and review. No new programme is yet discoverable in the government navigator.
- The generic opportunities page has category, keyword, country, sector, provider and deadline filters, but no dedicated event/tender detail view, saved lists, calendar export, reminders or direct link to a related approved announcement. These product journeys need completion and browser E2E evidence.
- Administrative source records are visible in the review queue for events, tenders and resources. Assistance evidence lives in the source register and programme payload; a richer review UI for the 750 rules remains outstanding.
- Confirm migration number 290 with Claude and rebase on the current integration branch before a PR. Do not apply this migration to hosted staging or publish records until the above checks and approval are complete.

## Continued implementation — 15 December 2026

The private ZIP was imported into a new isolated Supabase stack on ports 65420–65429: all 249 research records, 750 rules, 99 actions and 1,195 source rows were inserted. A private management queue was produced at `C:\Users\User\.codex\worktrees\government-opportunities\approval-package-private.json`. It retains every record ID, official URL, exception and action reference outside the public repository. The queue is **not** an administrative decision or an assertion that every source claim has been independently confirmed.

| Category | Supplied | Candidate for authorised evidence review | Held/unavailable | Source exception | Published |
| --- | ---: | ---: | ---: | ---: | ---: |
| Assistance programmes | 136 | 20 | 106 | 10 | 0 |
| Trade events | 57 | 51 | 6 | 0 | 0 |
| Tenders | 3 | 2 | 1 | 0 | 0 |
| Business resources | 15 | 14 | 0 | 1 | 0 |
| Announcements | 18 | 18 | 0 | 0 | 0 |
| Internal watchlist | 20 | 0 | 20 | 0 | 0 |

The 20 assistance candidates are among 30 research records marked active and needing matcher review. Seventeen official URLs passed an identity screen; three training programme identities and core terms were checked through indexed official SME Corp and HRD Corp content when direct automated fetches failed. Ten active records still need source resolution. Across all 136 programme URLs, the initial automated screen returned 82 name matches and 54 unresolved; the three specific official-content checks supplement that screen. These are candidates for authorised review, not publication approvals. Of 99 action URLs, 92 responded but still need contextual route checks, 4 were blocked or missing, and 3 showed placeholder content. Do not approve links from HTTP success alone.

The existing Navigator now has a batch proposal path for verified programme records. It reconciles existing and pending names, requires a manually registered official agency/source mapping, carries researched descriptions, amounts, dates and clearly labelled official-source research summaries, then calls the existing `gov_propose_manual` workflow. No programme is published by that action. The rule audit classifies all 695 unmapped rules with overlapping dimensions: 400 need profile input or an adapter, 280 use an unsupported operator, 89 are conditional, 38 document based, 25 discretionary, 295 require human judgement or are preferences, and 8 lack adequate evidence. Of 55 field/operator compatible rules, only mandatory rules with official-source citations may be proposed for machine matching under migration 291. A second publisher must approve the exact quoted rule, and its value must equal the research value. Zero rules are approved so far.

Administrators can select reviewed groups for batch verification and publication; each record still receives an individual audited RPC decision and publication requires a different reviewer. Verified announcements can be prepared in a batch as source-linked English drafts in the existing News editor; an editor and publisher must complete the normal content workflow. The opportunities listing now links to dedicated detail views and can rank reviewed cards by a business's stated industry, markets and event interest. Government assistance, training, international trade and News are linked as separate sections. The ranking is explicitly discovery relevance, never formal eligibility. The same EN/MS/TA copy and responsive layouts are used.

The private import and 750-rule structural audit passed. Final migration 291 and application checks are recorded in the release snapshot below.

The independent reviewer identified and we corrected two high-risk paths: automatic source registration from research text, and one-person approval of arbitrary matching values. The reviewer found no remaining confirmed critical or high authorization issue in the corrected design. A publisher must still inspect each quoted rule against the official document. Migration 290 and new migration 291 have no number collision in fetched `origin/release/inok-final` (latest migration 273); direct coordination with Claude remains outstanding.

## Rollback

## Release verification snapshot (15 December 2026)

The private ZIP was imported completely into the isolated local database: 136 programmes, 57 events, 3 tenders, 15 resources, 18 announcements, 20 internal watchlist items, 750 rules and 99 action links. All 229 non-watchlist records remain in the guarded research queue. The completed source checks produced a **candidate evidence-review queue** of 20 programmes, 51 events, 2 tenders, 14 resources and 18 announcements. Candidate means an authorized reviewer can inspect the supporting source and make a decision; it is not publication approval. The other 124 non-watchlist records require further verification or are held as unavailable. The 20 watchlist items remain internal. No imported research record has been approved for publication, so the package contributes **0 live Navigator programmes, 0 publicly visible opportunities, 0 functional new eligibility rules and 0 publication-ready records** in this test environment. Fifty-five rules have compatible field/operator mappings; all require first-person source review and independent second-person approval before matching.

Migration 291 adds a guarded rule review, publication checks for passed event and tender dates, and atomic announcement-to-News draft staging. The reviewer queue can batch-stage verified programme proposals through the existing Navigator version workflow and verified announcements through the existing News editor. These operations do not publish. A named reviewer and a different publisher remain required. No public raw research or private source details are exposed.

After merging `origin/release/inok-final` at `46fc90a`, a fresh isolated stack applied migrations 274–275 and 290–291 in order. Database tests: 51 files and 2,893 assertions passed. Unit tests: 72 files and 1,299 tests passed. Integration tests on that clean stack: 23 files and 189 tests passed, with 2 files and 25 tests skipped by the existing suite. Typecheck, production build and lint passed; lint reports 24 warnings and no errors. Focused browser tests passed on mobile and desktop for reviewed opportunity search/detail/action in English, Malay and Tamil, verified programme proposal staging, and concurrent News draft staging (6 of 6 after correcting the test's filter selection). A full browser run previously hit a Next web-server failure during desktop execution: 333 passed, 46 skipped, 5 did not run and about 229 failed or cascaded from the lost server. The original first failing desktop case passed when rerun alone. Treat the complete browser suite as unresolved until a segmented rerun completes. No hosted database or production content was changed.

The private consolidated approval package is generated by `scripts/prepare-opportunity-approval.py` from the private ZIP and source-check evidence. Keep its JSON output outside the public Git repository. Management can authorize reviewers to decide supported records without waiting for all exceptions, while publication remains subject to the existing controls.

The migration only creates new tables and RPCs and adds links to existing pages. Before any hosted application, remove the new page links and routes in a revert. For a local isolated stack, stop the temporary project. Do not delete records from a deployed database as a routine rollback: retain audit decisions and use a reviewed forward migration if schema removal is required.
