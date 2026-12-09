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
| SME Bank | https://smebank.com.my/ | Machinery and SME financing | Monthly | 2026-12-10 | Manual only: Cloudflare challenge blocks automated access; not bypassed | Hold | Not opened. High priority to check by hand (leads: Vanigham scheme, Pemerkasa Matching Grant) | R3 |
| SME Corp Malaysia | https://smecorp.gov.my/ | Grants and programmes | Weekly | 2026-12-10 | Manual only: Cloudflare challenge; not bypassed | Hold | Not opened. 2026 RMK-13 programmes reported in news only | R3 |
| EXIM Bank | https://www.exim.com.my/ | Export financing | Monthly | 2026-12-10 | Manual only: automated requests refused (403) | Hold | Not opened | R3 |
| KUSKOP | https://www.kuskop.gov.my/KuskopHalal/services.php | Halal and entrepreneur grants | Monthly | 2026-12-10 | Automatable, but pages list programme names only | Hold | Four halal grant names found, no terms or dates | R2 |
| Ministry of Finance | https://www.treasury.gov.my/ | Budget measures | Annually and at mid-year | 2026-12-10 | Manual (script got HTTP 421) | Hold | Not opened | R2 |
| MITI | https://www.miti.gov.my/ | Policy and programmes | Quarterly | 2026-12-10 | Manual | Hold | Home page yielded no opportunity content | R2 |
| Agri Malaysia | https://www.agrimalaysia.com.my/ | Agriculture trade fair | Monthly | 2026-12-10 | Manual (403 to script) | Hold | 2027 dates unconfirmed | R2 |
| MIHAS | https://www.mihas.com.my/ | Halal trade show | Monthly from March | 2026-12-10 | Automatable | Publish (2026 closed) | No 2027 dates | R1 |
| Maybank / Hong Leong (BNM fund pages) | https://www.hlb.com.my/ | Bank delivery of BNM funds | Quarterly | 2026-12-10 | Manual (Maybank timed out; HLB pages returned no product text) | Hold | No Malaysian commercial bank product recorded | R2 |
| Business chambers | (none checked) | Seminars, missions | Monthly | not checked | To be assessed | Hold | No chamber source was researched | R2 |
