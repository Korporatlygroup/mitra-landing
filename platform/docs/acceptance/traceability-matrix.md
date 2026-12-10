# Requirements traceability

| Requirement | Where it is built | Database / service | What the user can do | Test | Evidence | Status |
|---|---|---|---|---|---|---|
| Business profile and needs | components/gov/ProfileForm.tsx, business-help/actions.ts, lib/gov-ui.ts | migration 000240 (gov_assistance_profiles, gov_save_profile) | State needs, amount, industries, markets | E107; pgTAP 36 | mobile-01 screenshot | Passed locally |
| One catalogue with types and tags | admin/business-help/ProgrammeForm.tsx, actions.ts | migration 000240 (version data, gov_list_programmes.attrs) | Admin records type, purpose, repayment, markets | pgTAP 36 | database test output | Passed locally |
| Eligibility check | lib/gov-matching.ts | published rules | Never treats unknown as met | gov-matching.test.ts | unit output | Passed locally |
| Relevance and reasons | lib/gov-relevance.ts, ProgrammeCard.tsx | attrs, profile | Matches and possibly relevant, with reasons | gov-relevance.test.ts, E107 | mobile-02 screenshot | Passed locally |
| All opportunities and filters | business-help/page.tsx | gov_list_programmes | Filter and search | E80, E81, E107 | desktop-03 screenshot | Passed locally |
| Information sources | docs/opportunity-research/, scripts/opportunity-candidates.mjs | none (offline) | Review list for editors | catalogue-evaluation.test.ts | source register | Researched; nothing published |
| Recurring collection | existing page monitor and manual entry | scheduled worker (off for these sources) | Manual review by a person | not run | source register | Not automatic; owner needed |
| Distribution of new matches | existing in-app notices and preferences | gov_emit_events (migration 000240) | Notice when a new item serves a stated need | pgTAP 36 | database test output | Passed locally |
| Directory, listings, enquiries | existing | existing | Find a business and message it | existing browser tests | Passed locally (full browser run) | Passed locally (full browser run) |
| Quotation in conversation | enquiries pages, components/deals, lib/money.ts, lib/quote-draft.ts | migration 000241 | Quote, change, accept, notices | E106; pgTAP 35 | qa-evidence-quotation screenshots | Passed locally |
| Payment protection / escrow | not built |  |  |  |  | Blocked: partner decision |
