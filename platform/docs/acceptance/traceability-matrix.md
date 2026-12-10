# Requirements traceability

| Requirement | Where it is built | Database / service | What the user can do | Test | Evidence | Status | Note |
|---|---|---|---|---|---|---|---|
| Register and list a business, products and services | existing sign-up, quick start, listing | existing | Register, list, be found | existing browser tests | full browser run | Done | Unchanged |
| Country, state and date of incorporation; structure; registration | ProfileForm.tsx, existing verification form | 000240 | Record them in the programme profile | E107, pgTAP 36 | screens | Done | Asked in the programme profile, not at sign-up |
| Up to three industries; size, employees, years | ProfileForm.tsx | 000240 | Choose and save | E107, pgTAP 36 | screens | Done |  |
| Online presence, selling platforms, chamber, halal (self-declared) | ProfileForm.tsx | 000240 | Optional answers | pgTAP 36 | database tests | Done | Never shown publicly |
| Growth interests, funding purposes and amount | ProfileForm.tsx | 000240 | Tick several, give an amount | E107, unit | screens | Done |  |
| Target markets, separate from current markets | ProfileForm.tsx | 000240 | Choose target countries | unit | unit | Partly | Current operating markets are not asked separately |
| One catalogue with tags, conditions, purposes, links and dates | ProgrammeForm.tsx | 000240 | Admin records them | pgTAP 36 | database tests | Done | Restriction, guarantee and focus tags come from research or import; the admin form keeps them but cannot edit them |
| Research: agencies, banks, chambers, training, trade fairs | docs/opportunity-research | offline | Review list for editors | evaluation test | source register | Partly | 68 records. Several agencies block automated reading; state agencies and some organisers not covered |
| Published information that users can see | catalogue | two-person approval |  |  |  | Blocked | Needs a second administrator |
| Relevance, eligibility and availability kept separate, with reasons | gov-relevance.ts, gov-matching.ts | 000240 | See why, what is missing, whether open | unit, E107 | screens | Done | Tested on researched records, not by outside users |
| Browse and filter all opportunities | business-help pages | gov_list_programmes | Filter by type, purpose, industry, state, status, provider | E80, E81, E107 | screens | Done |  |
| Follow topics; preferences in settings | BulletinPrefs.tsx | 000242 | Choose topics and frequency | E108, pgTAP 37 | screens | Done |  |
| General and personalised news views | news pages | 000242 | "For you" uses industry, state and followed topics | E108 | screens | Partly | Followed topics label and lead the page shown; they do not search older pages. Development interests from the profile are not used for news |
| Weekly or two-weekly digest | news-digest.ts | 000242 | Receive relevant news | unit, E108 | local mailbox | Done | Switched off in release; real inbox not tested |
| Consent, unsubscribe, bounce and complaint, no duplicates, limits, no empty email | email routes | 000242 | One-click unsubscribe | unit, E108, pgTAP 37 | local mailbox | Done | Resend webhook secret not configured |
| Immediate alerts, deadline reminders and in-app notices for programmes | existing notification settings | gov outbox | Choose immediate, daily or weekly | pgTAP, E81 | database tests | Partly | Built, but the scheduled job that sends them is not running in production |
| Recurring updates with admin visibility | admin overview, editorial process | monitor (off) | See failures, pending, expired, closing | browser run | document | Partly | Manual process; no owner; no automatic collection |
| Buyer requirement matching and business/product discovery | existing requests, directory, catalogue | existing | Post a need, find sellers and products | E40, E43, E60, E90 | full browser run | Done |  |
| Messaging and seller enquiry tracking | existing | existing | Message, track leads | E41, E98, E99 | full browser run | Done |  |
| Quotations: send, revise, open from message, agreement | components/deals | 000241 | Quote, change, accept | E100, E104, E106, pgTAP 35 | screens | Done | Not a payment |
| International supplier discovery and bulk sourcing | Products from India, sourcing | existing | Search, request price, send bulk requirement | E60, E80 | screens | Partly | Works with INOK-approved supplier partners (India). Not checked with real suppliers on the live site |
| Payment protection / escrow | not built |  |  |  |  | Blocked | Partner decision |
| Insights hub: public articles, categories, search, featured, related, sharing, sign-up links | news pages | 000244 | Read and search without an account | E109, pgTAP 38 | screens | Done | Not released. Hosted on app.inok.my; inok.my only links to it |
| Insights hub: programme facts come from one record | news_programmes | 000244 | Correction shows on the article | E109 | browser run | Done |  |
| Insights hub: editor, review, publisher, preview, history, schedule | admin news | 000243, 000244 | Staff publish without developer help | E109, pgTAP 38 | screens | Done | Scheduling uses the existing publication date; not separately browser tested |
| Insights hub: relevance reasons and "Recommended for me" | lib/insights.ts | profile | See why an item is shown | unit | unit | Partly | Looks at the newest 50 articles; the rules are unit tested, "Not relevant" is browser tested |
| Insights hub: social media kit and preview metadata | SocialKit, article page | none | Copy captions and tracked links | unit, E109 | screens | Done | Preview not checked on real LinkedIn or Facebook; no generated graphics |
| Insights hub: search engine basics (addresses, sitemap, robots, article data) | sitemap.ts, robots.ts | none | Pages can be indexed | E109 | browser run | Done | No promise of ranking; speed not measured |
| Insights hub: featured businesses with consent | editor | 000244 | Link a listing; consent required | pgTAP 38 | database tests | Done | Consent is a tick by staff; keep the written agreement |
| Insights hub: counts of views and clicks | event route | 000244 | See totals by source | E109, pgTAP 38 | database tests | Partly | Registrations and enquiries are not traced to an article; counts can be inflated and include staff |
| Insights hub: newsletter for visitors without an account | not built |  |  |  |  | Missing | Optional in the request; needs consent and email confirmation |
| Insights hub: information collection schedule and editorial guide | docs | manual | Weekly and two-weekly routine | document | document | Partly | Manual; no owner named; no social media account is connected |
| Insights design: lead story, picture cards, topic bar, calendar, mobile layout | news pages, insights.css | none | Find and read on phone and computer | E108 to E110 | screens, before and after | Done | Not released. Looks best once real cover pictures are added |
| Insights media: cover crop, pictures with captions, PDF documents, YouTube | editor, ImagePicker | 000245 | Editors add media without a developer | E110, pgTAP 39 | browser run | Done | PDF upload needs the virus scanner in production |
| Insights layouts by type: funding, event, guide, announcement, featured business, news | ArticleView | 000245 | Each type shows its own facts | E110 | screens | Done |  |
| Insights reader actions: save, follow, reminder, calendar file, checklist, Useful / Not relevant, report | news actions | 000245 | Every button works | E110, pgTAP 39 | browser run | Done | Reminders are notices inside INOK, not email or phone alerts |
| Phase 1: provider conditions with AND/OR, numbers and dates | ConditionBuilder, lib/conditions.ts | 000246 | Editor records conditions without a developer | unit, pgTAP 40, E111 | database and browser tests | Done | Not released |
| Phase 1: profile answers used by conditions | business profile form | 000246 | No duplicate questions; changes affect results | E111 | browser run | Done |  |
| Phase 1: matching preview and recipient selection | admin news | 000246 | Counts only; nothing sent outside INOK | E111, pgTAP 40 | browser run | Done | Email or WhatsApp awaits a management decision |
| Phase 1: 8 prepared opportunity posts | docs/phase1-opportunity-posts.md | none | Real provider terms, not published | E111 | document | Partly | Publication needs an editor and a re-check of each source |
| Assistance redesign: discovery panel, need filters, cards, plain statuses, programme page | business-help pages | none | Find, understand and act | E112, E80, E81, E107 | screens, before and after | Done | No agency logos; no permission held |
