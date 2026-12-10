# Opportunity source register

Last checked for every row: 2026-12-10. "Script" means a plain HTTP fetch that honours robots.txt; "browser" means a normal rendered browser page.

**Publication status** is about INOK's data, not the provider: "Publish" = records can be shown with a link to the source; "Review first" = show only after a human check; "Hold" = no records, do not publish.

**Review process (referenced as R1 to R3)**
- R1: automated text diff; a person re-reads any changed condition quote and date before it goes live.
- R2: a person opens the page, confirms each condition and status, then updates `checked_on`.
- R3: ask the provider (or get permission / an official feed) before publishing anything.

In all cases: mark a record closed on the day its `closes_on` passes, and never mark it open without a stated future date or an open statement on the provider page.

| Organisation | Source URL | Information category | Frequency | Last checked | Collection method | Publication status | Known limitations | Review |
|---|---|---|---|---|---|---|---|---|
| TEKUN Nasional | https://www.tekun.gov.my/ | Micro and SME financing | Monthly | 2026-12-10 | Automatable (static HTML; some old URLs return 404) | Publish | No equipment purpose stated; online vs counter application wording differs | R1 |
| MARA | https://www.mara.gov.my/en/ent-business-finance/spim/ | Bumiputera financing (machinery) | Monthly | 2026-12-10 | Automatable (static HTML) | Publish | No application dates | R1 |
| Agrobank | https://www.agrobank.com.my/ | Agri financing, machinery | Monthly | 2026-12-10 | Browser/manual (script fails TLS certificate chain check) | Publish | Some amounts and rates absent; table layout ambiguous | R2 |
| Bank Rakyat | https://www.bankrakyat.com.my/ | SME and micro financing | Quarterly | 2026-12-10 | Browser to find links (JavaScript site); disclosure PDFs automatable | Review first | Product pages carry no terms; PDFs give illustrations only. Commercial Hire Purchase-i sheet not found | R2 |
| Bank Negara Malaysia | https://www.bnm.gov.my/our-roles/financial-inclusion/sme-financing/bnms-fund-for-smes/ | SME funds (via banks) | Monthly | 2026-12-10 | Browser/manual (script gets HTTP 403); brochures are PDFs | Publish; ADF and AF review first | ADF and AF not on the current funds page | R2 |
| SJPP | https://www.sjpp.com.my/ | Government guarantees | Monthly (weekly near 31 Dec 2026) | 2026-12-10 | Automatable (static HTML) | Publish | A guarantee is not a loan; equipment not expressly listed | R1 |
| MIDF / MBSB | https://www.growyourbusiness.com.my/ | Soft financing, machinery, digital | Monthly | 2026-12-10 | Automatable (static HTML) | Publish | No application windows or dates; grants page lists only an aerospace/E&E fund (not recorded) | R1 |
| MIDA | https://www.mida.gov.my/ | Matching grants | Monthly | 2026-12-10 | Automatable (HTML and PDF) | Publish (closed) | Only DIAF-ESG checked; Smart Automation Grant not checked | R2 |
| NCIA (NCER) | https://www.ncer.com.my/ | Regional grants and programmes | Quarterly | 2026-12-10 | Browser/manual (content rendered by JavaScript) | Publish with caveats | Little eligibility detail | R2 |
| MATRADE | https://www.matrade.gov.my/en/export-to-the-world/step-6-financial-assistance | Export grants | Monthly | 2026-12-10 | Automatable (press release timed out once; opened in browser) | Publish | Trade event calendar URL not found (404 on guessed paths) | R1 |
| MDEC | https://www.mdec.my/initiatives-grants | Digital and AI programmes | Monthly | 2026-12-10 | Browser/manual (listing rendered by JavaScript) | Review first | No current SME-facing AI or digital grant window found | R2 |
| MITRA | https://www.mitra.gov.my/ms/modal-insan | Grants for Indian entrepreneurs | Weekly | 2026-12-10 | Automatable listing; application notices need manual reading | Publish (closed) | Application terms for Uyarvu MADANI not found on the portal | R2 |
| INSKEN | https://www.insken.gov.my/insken-masterclass/ | Training and seminars | Weekly | 2026-12-10 | Automatable | Publish | Sessions are short-lived | R1 |
| Yayasan Hijrah Selangor | https://hijrahselangor.com/ | State micro financing | Quarterly | 2026-12-10 | Automatable (product pages hold placeholder text; use the FAQ) | Publish | Terms only in FAQ | R2 |
| AgriTech India organiser | https://www.agritechindia.com/ | Bengaluru trade fair | Monthly | 2026-12-10 | Automatable | Publish | Organiser name from third-party listings | R2 |
| Indian missions (government) | https://www.indembassybern.gov.in/ | India trade fair notices | Quarterly | 2026-12-10 | Automatable (PDF) | Review first | Not the organiser's own site | R2 |
| UAS Bangalore | https://www.uasbangalore.edu.in/krishimela-2026/ | Krishimela | Monthly from August | 2026-12-10 | Automatable | Publish (closed) | Partly Kannada | R1 |
| Messe Muenchen India / HortiConnect | https://agriconhorticonnect.com/ | Horticulture expo | Quarterly | 2026-12-10 | Automatable | Publish (closed) | No next edition announced | R1 |
| SME Bank | https://smebank.com.my/ | Machinery and SME financing | Monthly | 2026-12-10 | Not accessible: Cloudflare challenge (HTTP 403) in script and in the browser; not bypassed | Hold | A person should check. Lead (press reports and a search listing only, not recorded): Vanigham scheme for Indian entrepreneurs, https://www.smebank.com.my/skim-pembiayaan-vanigham, RM100,000-RM300,000, reported open to 31 December 2027 | R3 |
| SME Corp Malaysia | https://smecorp.gov.my/ | Grants and programmes | Weekly | 2026-12-10 | Not accessible: Cloudflare challenge (HTTP 403) in script and in the browser; not bypassed | Hold | A person should check. News-only leads: PKSlestari 2027 allocation; RMK-13 programmes | R3 |
| EXIM Bank | https://www.exim.com.my/ | Export financing | Monthly | 2026-12-10 | Browser/manual (opens normally; script refused) | Hold | Programme and product pages show headings only, terms are in PDFs (not downloaded). Slides name Export Leap, Go-SMExport and Go-Export GreenTech | R2 |
| KUSKOP | https://www.kuskop.gov.my/ | Halal and entrepreneur grants | Monthly | 2026-12-10 | Browser/manual | Hold | Pages link to other agencies or list names only; calendar showed past events; no terms or dates | R2 |
| Ministry of Finance | https://www.mof.gov.my/portal/en | Budget measures | Annually and at mid-year | 2026-12-10 | Browser/manual (treasury.gov.my returns HTTP 421; use mof.gov.my) | Hold | Home page is news only; no application notice found | R2 |
| MITI | https://www.miti.gov.my/ | Policy and programmes | Quarterly | 2026-12-10 | Manual | Hold | Home page yielded no opportunity content | R2 |
| Agri Malaysia | https://www.agrimalaysia.com.my/ | Agriculture trade fair | Monthly | 2026-12-10 | Not accessible: Cloudflare challenge (HTTP 403); not bypassed | Hold | A person should check; 2027 dates unconfirmed | R3 |
| MIHAS | https://www.mihas.com.my/ | Halal trade show | Monthly from March | 2026-12-10 | Automatable; 2027 date is in a banner image | Publish | 2027 dates 4-7 August; rest of page still says 2026 | R2 |
| Maybank | https://www.maybank2u.com.my/maybank2u/malaysia/en/business/financing/sme_digital_financing.page | SME and women's financing, BNM fund delivery | Monthly | 2026-12-10 | Browser/manual (script timed out earlier) | Publish | Some old URLs return 404 | R2 |
| Hong Leong Bank | https://www.hlb.com.my/ | Bank delivery of BNM funds | Quarterly | 2026-12-10 | Manual (pages returned no product text) | Hold | Not rechecked in the browser | R2 |
| MATRADE trade event system | https://tpms.matrade.gov.my/matrade-tpms/publicityActivityList | Overseas pavilions, fees, closing dates | Weekly | 2026-12-10 | Browser/manual (filter by year) | Publish | 2027 had 5 entries; WHX Dubai 2027 shown as cancelled (not recorded). 2028 and the 2026 entries were not reviewed | R2 |
| FMM | https://www.fmm.org.my/EventsPage | Seminars, business missions | Weekly | 2026-12-10 | Automatable | Publish | Colombo mission (12-16 January 2027) closed 30 November 2026, not recorded; only one seminar recorded of many | R1 |
| MICCI | https://www2.micci.com/ | Chamber events | Monthly | 2026-12-10 | Automatable | Hold | No dated event from December 2026 on the home page | R2 |
| ACCCIM | https://www.acccim.org.my/en/events/ | Chamber events, missions | Monthly | 2026-12-10 | Automatable | Hold | Latest listed events already past | R2 |
| MAICCI | https://maicci.org.my/ | Indian chamber events | Quarterly | 2026-12-10 | Automatable | Hold | Events section empty (points to Facebook) | R2 |
| SME Association of Malaysia | https://smemalaysia.org/events/ | SME events | Quarterly | 2026-12-10 | Automatable | Hold | No current dated events | R2 |
| NCCIM | https://nccim.org.my/ | National chamber | Quarterly | 2026-12-10 | Not accessible: HTTP 403 to script, Cloudflare challenge in browser; not bypassed | Hold | A person should check | R3 |
| HRD Corp | https://hrdcorp.gov.my/ | Training schemes | Monthly | 2026-12-10 | Not accessible: HTTP 403 to script, Cloudflare challenge in browser; not bypassed | Hold | A person should check | R3 |
| BSN | https://www.bsn.com.my/page/MSMEMadani | Digitalisation grant | Monthly | 2026-12-10 | Automatable | Review first | No dates on the page | R2 |
| PUNB | https://www.punb.com.my/ | Bumiputera financing | Quarterly | 2026-12-10 | Automatable | Publish | Only PROSPER GROW recorded; no rate or dates | R2 |
| MDEC (MDSG) | https://mdec.my/mdsg | Digital scale-up grant | Quarterly | 2026-12-10 | Automatable | Publish (closed) | For solution developers | R1 |
| Indusfood (TPCI) | https://www.indusfood.co.in/ | India food trade show | Monthly | 2026-12-10 | Automatable | Publish | No buyer-support terms on home page | R1 |
| AAHAR (ITPO) | https://www.indiatradefair.com/ | India food and hospitality fair | Monthly | 2026-12-10 | Not accessible: HTTP 403 to script, Cloudflare block page in browser | Hold | Third-party listings give 2-6 March 2027 (unconfirmed) | R3 |
| IMTEX | https://www.imtex.in/ | India machine tool show | Quarterly | 2026-12-10 | Not accessible: HTTP 403 to script, Cloudflare challenge in browser; not bypassed | Hold | A person should check | R3 |
| beautyexpo | https://www.beautyexpo.com.my/ | Beauty trade show | Quarterly | 2026-12-10 | Not accessible: HTTP 403 to script and browser | Hold | A person should check | R3 |
| MIFF, Metaltech, MIFB, FHM, Cosmobeaute | https://miff.com.my/ ; https://www.metaltech.com.my/ ; https://www.mifb.com.my/ ; https://www.foodandhotel.com/ ; https://www.cosmobeautemalaysia.com/ | 2027 Malaysian trade fairs | Monthly | 2026-12-10 | Automatable | Publish | Booking deadlines not published | R1 |
| State agencies | (no source recorded) | State grants (Sabah SME-UP, Penang digital budget seen in news) | Monthly | 2026-12-10 | Search only | Hold | Official state pages not yet checked, apart from Hijrah Selangor and NCIA | R2 |
