# INOK gap matrix (audit of release `2588ace`, 2026-12-10)

Status key: **Working**, **Partial**, **Broken**, **Missing**, **Blocked**. "Observed" is from code reading and local tests, not from signed-in production use.

| # | Management requirement | What existed | Observed | Gap and improvement | Priority | Acceptance |
|---|---|---|---|---|---|---|
| 1 | "Which grants help me buy equipment?" | Matcher compared published eligibility rules; need was one of financing / grant / training / growth | Partial: no funding purpose, amount or machinery concept | Funding purposes on both sides, amount check, relevance ranking with reasons | P0 | Equipment-only matches are programmes that state equipment; honest empty state otherwise |
| 2 | Collect business interests and capabilities | Optional size, staff, years, registration, state, community, citizenship, age | Partial | Interests (multi), amount, industries (3), target markets, year, online selling, memberships, halal, capital, turnover; reuse category, state and registration from the business profile | P0 | Optional, private to the business, absent fields preserved |
| 3 | Keep registration simple | Three-step quick start | Working | Unchanged; extra questions sit in the dashboard "needs" form behind "More about your business" | P1 | Registration has no new questions |
| 4 | One catalogue for grants, finance, training, fairs, export | Programme catalogue with funding type; news bulletins | Partial: no event, export or sourcing types | Opportunity type, purposes, markets, location, repayment, rate, fees on the same catalogue | P0 | Financing is never labelled a grant (enforced in the database) |
| 5 | All Opportunities and Recommended for Me | Tabs "All programmes" and "Recommended" | Partial: no reasons, one filter | Renamed tabs, reasons on each card, matches and "possibly relevant" groups, filters by type, purpose, industry, state, status, provider | P0 | Browser test E107, desktop and 360px |
| 6 | Enough information in the catalogue | Production: 4 programmes, 14 news items (last checked 2026-11-18) | Partial: too thin to answer most needs | Source research and register; publication needs two administrators | P0 | Records carry official source and check date |
| 7 | Keep information current | Manual entry, page monitor, two-person review, 14 and 3 day reminders | Partial: scheduled fetching is off for the entered sources | Source register with cadence; do not describe as automatic | P1 | Cadence has a named owner |
| 8 | Deliver information to businesses | In-app outbox for new matches and deadlines; email queued only if enabled | Partial: new-match notice used funding type only | Notice also fires on shared funding purposes; no new SMS or WhatsApp | P2 | Preference settings respected |
| 9 | Directory, listings, enquiries, conversations | Implemented | Working in local journeys (ten-business simulation, 2026-11-26) | None beyond item 10 | | |
| 10 | Quotation inside a conversation | Implemented | Partial and broken: multi-line messages refused, totals omit delivery and tax, quote notification had no Open button, no new quote after expiry or decline, Send could use stale values | Fixed on `fix/quotation-flow` (11 findings) | P0 | E106 and database test 35 |
| 11 | International sourcing | Sourcing requests and supplier catalogue | Working in code; not re-tested in this audit | None planned | P2 | |
| 12 | Payment protection / escrow | Not built | Blocked: commercial partner decision | Stays documented; quotation acceptance is not payment | | |
