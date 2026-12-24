# Launch hand-off for Musab

Prepared on 2026-12-23. Base branch: `release/inok-final`. Nothing here has been applied to a hosted or live database.

## 1. Branches to merge, in order

| # | Branch | What it does | Depends on |
|---|---|---|---|
| 1 | `feat/gated-articles` | Logged-out readers see a preview of gated news categories, with a sign-in prompt | none |
| 2 | `fix/anon-insight-extra` | `insight_extra` stops returning media and video to logged-out readers on gated articles | 1 (uses `private.news_gated()`) |
| 3 | `fix/government-only-listings` | Research catalogue limited to government and government-backed bank providers, with a database guard on new publishes | none |

- `integration/ready` is `release/inok-final` with all three merged in this order. The merges were clean and need no conflict fixes. Merging `integration/ready` alone has the same result.
- CI (`platform-ci.yml`) runs pgTAP tests 52, 53 and 54 on push. They haven't run anywhere yet, so check CI is green before merging.

### Other unmerged branches (not merged; `git merge-tree` against `integration/ready`)

- **Clean:**
  - `docs/email-routing-delivery-requirements`
  - `docs/ops-privacy-readiness-proposals`
  - `experiment/cf-swr-prefetch`
  - `feature/atlas-gov`
  - `feature/redesign-admin`
  - `feature/redesign-directory`
  - `feature/redesign-messaging`
  - `feature/redesign-readiness`
  - `fix/scanner-ci-freshclam`
  - `integration/wp2-wp3`
  - `staging`
  - `test/ten-business-simulation`
- **Conflicts with this work:**
  - `feature/atlas-news`: `ArticleView.tsx`, `news.ts`
  - `feature/redesign-news`: `news.ts`
  - `yunus/inok-matching`: `docs/i18n-coverage.md`
- **Conflicts unrelated to this work:**
  - `feature/legal-drafts-readiness`: legal content and its test
  - `feature/turnstile-optional`: messages, signup action, `proxy.ts`
  - `fix/agent-suite-and-findings`: sourcing pages and agent specs
  - `fix/signup-email-unavailable`: messages
- **Landing-site branches:** these come from the `main` landing history, so they conflict on landing files (`site.json`, `media.json`, `index.astro` and so on):
  - every `landing/*` branch
  - the `codex/landing-*` branches
  - `uiux/landing`
  - both dependabot branches

  They aren't platform merges.

## 2. Migrations, in order, with rollbacks

| Migration | Rollback | Test |
|---|---|---|
| `20260701000331_gated_articles.sql` | `supabase/rollback/000331_down.sql` | `52_gated_articles.test.sql` |
| `20260701000332_anon_insight_extra.sql` | `supabase/rollback/000332_down.sql` | `53_anon_insight_extra.test.sql` |
| `20260701000333_research_provider_type_guard.sql` | `supabase/rollback/000333_down.sql` | `54_research_provider_type_guard.test.sql` |

- These follow 330, the latest on release, with no duplicate numbers.
- Roll back in reverse order: 333, then 332, then 331. Rollback 332 must run before 331.
- **Migration 333 blocks new publishes from the research queue until import packages carry `provider_type`** (`government` or `government_backed_bank`). Records that are already published aren't affected.

## 3. Environment variable names (names only, no values)

- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- **Site:** `SITE_URL`, `MAIN_SITE_URL`, `LANDING_ORIGINS`, `ACCESS_GATE`, `GUIDES_ENABLED`
- **Mail:** `MAIL_FROM`, `SMTP_URL`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`
- **Jobs:** `CRON_SECRET`, `SCHEDULE_GOV_JOBS`, `GOV_WORKER_SECRET`, `GOV_WORKER_CONTACT`
- **Malware scanning:** `MALWARE_SCANNING`, `CLAMD_HOST`, `CLAMD_PORT`, `CLAMD_TIMEOUT_MS`
- **Search:** `INDEXNOW_KEY`, `INDEXNOW_HOST`, `INDEXNOW_KEY_LOCATION`
- **Optional CI secret for scheduled backups:** `SUPABASE_ACCESS_TOKEN`
- **Payments (Billplz, off by default):** `BILLPLZ_ENABLED`, `BILLPLZ_BASE_URL`, `BILLPLZ_API_KEY`, `BILLPLZ_X_SIGNATURE_KEY`, `BILLPLZ_COLLECTION_ID`

## 4. Still to set up

- **Weekly backup.** Open in `docs/launch-checklist.md`. Run `deploy/backup/backup.sh`, then `restore-test.sh`, weekly on production once real data exists. Before it can run on a schedule, a GitHub Actions job needs the `SUPABASE_ACCESS_TOKEN` repository secret (`docs/backup-and-recovery.md`).
- **Uptime check on `/api/v1/health`.** Open. The route exists (`src/app/api/v1/health/route.ts`), but no monitor is configured. Cloudflare Health Checks need a paid plan, so use a free external monitor or Workers observability logs. Also add an alert for scheduler failures.

## 5. The 11 listing decisions (research catalogue)

| Record(s) | Decision | Evidence in the record |
|---|---|---|
| 8 MIDF schemes: SFSAM, SFDT, FRF, HATI, SMETF, M-WiSE, SGBF, SBF | `government_backed_bank` | Owner decision. Provider "MIDF (MBSB group)" |
| Hijrah Selangor NIAGA PLUS / SURI PLUS | `government` | Owner decision. Provider "Yayasan Hijrah Selangor", state micro-financing |
| Indusfood 2027 | removed | Organiser is the Trade Promotion Council of India; the record says only "supported by India's Department of Commerce", not organised or co-organised by an agency or ministry |
| Krishimela 2026 | removed | Organiser is the University of Agricultural Sciences, Bangalore; no government agency or ministry named as organiser |

- The research file now holds 54 records: 39 `government` and 15 `government_backed_bank`. All 54 are candidates.
- Separately, 5 published private-organiser events were rejected in the admin research queue on 2026-12-23: MIFF, METALTECH & AUTOMEX, Food & Hospitality Malaysia, MIFB and Cosmobeauté.

## 6. Payments (Billplz)

Branch `feat/billplz-payments`. **Off by default:** nothing changes for free users until `BILLPLZ_ENABLED=true` *and* the four other values are set. While it is off, the Pay section is hidden and the callback route answers 404.

**What to set (Worker secrets or `.env.local`; names only here):**

| Name | Value |
|---|---|
| `BILLPLZ_ENABLED` | `false` until launch of paid plans, then `true` |
| `BILLPLZ_BASE_URL` | `https://www.billplz.com/api/` (production) |
| `BILLPLZ_API_KEY` | API Secret Key from the Billplz account settings |
| `BILLPLZ_X_SIGNATURE_KEY` | X Signature Key from the Billplz account settings (X Signature must be enabled there) |
| `BILLPLZ_COLLECTION_ID` | The collection the membership bills go into |

**Callback URL to make reachable over HTTPS (port 443, public, no access gate):**
`<SITE_URL>/api/v1/payments/billplz/callback`, for example `https://app.inok.my/api/v1/payments/billplz/callback`.
- Billplz refuses `http://` or any port other than 443 (422 when creating the bill).
- The app's proxy (and so `ACCESS_GATE`) skips `/api/*`, so the app doesn't block it. Make sure no Cloudflare rule (WAF, Access, bot protection) blocks Billplz's POSTs to this path, or every payment stays pending.
- The return page is `<SITE_URL>/<locale>/settings/membership/payment`. It only shows status from our database.

**How it works:**
- "Pay" (owner or manager only) creates a pending payment. The amount comes from the database: founding RM99 = 9900 sen, standard RM399 = 39900 sen. Then it creates the bill and sends the user to the Billplz page.
- Only the signature-checked callback marks a payment paid and sets the yearly membership (`org_plan_memberships`). Repeats are no-ops.
- Billplz v3 has no subscriptions, so renewal is a new yearly bill.
- The membership record isn't read by any feature yet. Nothing is restricted for unpaid users.

**Migration and rollback:**
- Migration: `20260701000440_payments.sql`. Rollback: `supabase/rollback/000440_down.sql`. Test: `55_payments.test.sql`.
- **Roll back 440 first**, then the earlier ones in reverse order (430, 420, 410, 400, 390, 380, 370, 360, 334, 333, 332, 331).
- The rollback drops all payment rows: export them first if any real payment exists.

## 7. Notes

- **Mandarin (zh-Hans):** the gate prompt strings are draft machine translations, marked "native-speaker check pending" in `docs/i18n-coverage.md`. This isn't a blocker.
- **Typecheck and build** couldn't be checked locally because `lucide-react` isn't installed. Run `npm ci` in `platform/` first; CI does this.
- **Media buckets** `insight-files` and `insight-covers` are public. A file stays downloadable by anyone who already has its address.
- **Admin guide:** `docs/admin-runbook.md`.
