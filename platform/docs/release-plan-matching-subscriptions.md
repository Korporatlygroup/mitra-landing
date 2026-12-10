# Release plan: matching, quotation fixes and subscriptions

Status: **prepared, not approved, nothing deployed.** Written 10 December 2026.

## What ships
- Pull request 38 (quotation fixes, migration `20260701000241`) and pull request 39 (matching, business profile, subscriptions; migrations `000240` and `000242`), both into `release/inok-final`.
- The release commit is the head of `release/inok-final` after both merges. Its files must equal those of the tested combined branch (check with `git diff <tested commit> HEAD -- platform` and expect nothing).

## Before applying anything (each step needs the owner's yes)
1. CI green on both pull requests.
2. **Take a production backup** with `deploy/backup/backup.sh tykdrzrszznwlcyxmgrg <folder outside git>` and run the row-count comparison. Production has no platform backups and no point-in-time recovery (checked read-only on 10 December 2026), so this is the only recovery point.
3. `supabase migration list` must show only `000240`, `000241` and `000242` missing, in that order.

## Order
1. Database: apply `000240`, `000241`, `000242`. The changes are additive, so the current application keeps working.
2. Merge both pull requests.
3. Worker: build from the merge commit (`npm run cf:build:production`, no `.env` files in `platform/`), deploy, record the version ID.
4. Read-only smoke checks: `/api/v1/health`, home, directory, programme list, news, sign-in page. `GET /api/v1/email/unsubscribe` without a token answers "link not valid". `POST /api/v1/webhooks/resend` answers 404 while no secret is set.
5. Signed-in checks by the owner or an authorised test account. Report them as not tested otherwise.

## What stays switched off after release
| Item | Setting | Turning it on needs |
|---|---|---|
| News digest, reminders, programme alerts | Worker variable `SCHEDULE_GOV_JOBS` unset | Add it as `on` in `wrangler.production.jsonc`, set the `GOV_WORKER_SECRET` secret, deploy, and approval to send email |
| Bounce and complaint reports | `RESEND_WEBHOOK_SECRET` unset | Create the webhook in Resend for `/api/v1/webhooks/resend` (bounced and complained), store its signing secret |
| Source monitoring and notifications | Admin switches | Second administrator |

Turn on bounce and complaint reports **before** any bulk email. Send first to authorised inboxes only and check delivery, the unsubscribe link and the provider dashboard.

## Rollback
- Redeploy the currently live Worker version `3c14c4c1-d809-471a-aaa0-c6cf3055fb8a`. Leave the database as it is.
- If any digest or alert email has already gone out, the old Worker has no unsubscribe page, so also switch **Monitoring** and **Notifications** off and keep `SCHEDULE_GOV_JOBS` unset. Opt-outs requested meanwhile must be applied by hand.
- A data-level restore should not be needed. If it is, follow `backup-and-recovery.md`; anything written after the backup is lost.

## Removing a suppression
An address is suppressed after a permanent bounce or a complaint. To lift one after the person asks, a database owner deletes its row from `public.email_suppressions` and records who asked and why.

## Publication dependency
Publishing programmes needs two different administrators. Production has one staff membership, so **no new programme can be published yet**. The owner must name a second person, who creates their own account, enrols MFA and receives the `admin_super` or `admin_content` role (both include publishing). The same account must never be shared. This control is not to be bypassed.

## Tested version

Browser, database and unit tests ran on the combined commit `cee6a4dedc0b8a61f117e55065f1ddb5b9022cfa` (local branch `test/matching-quotation-integration`, 10 December 2026). The release commit is the merge commit on `release/inok-final` whose `platform/` application files equal the tested ones; verify with `git diff cee6a4d <merge> -- platform/src platform/supabase`.
