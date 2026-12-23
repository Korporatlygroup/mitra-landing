# INOK admin runbook

A one-page guide for INOK reviewers. The admin area is at `https://app.inok.my/<locale>/admin`, for example `/ms/admin`.

## 1. Two-step login

- Every admin role needs two-step login, using an authenticator app (TOTP).
- First visit: you are sent to **/mfa/enrol**. Scan the QR code with your authenticator app and enter the 6-digit code.
- Later sign-ins: after your password you are sent to **/mfa/verify** for a fresh code. The sidebar shows "log masuk 2 langkah" once this is done.
- A lost phone can't be fixed in the admin screens. Ask another admin or the platform owner to reset your factor.
- Never share a code. INOK staff will never ask you for one.

## 2. Approve or reject a business listing

1. Open **Senarai perniagaan** (Business listings) and pick a listing. The number beside the menu item is how many are waiting.
2. Check the profile, services, links and documents against the completeness panel (see section 3).
3. Under **Decision**, choose one:
   - **Approve and publish**: the listing goes live.
   - **Ask for changes**: the owner gets your reason and can edit and resubmit.
   - **Do not accept**: the listing stays off the public site.
4. **Reason** is required for "Ask for changes" and "Do not accept". The business owner reads it, so write it clearly and politely. Maximum 1000 characters.
5. Click **Save**. The decision is added to the listing's history and the audit log.
6. To take a live listing down, use **Suspend** on the same page. It needs a reason of 5 to 1000 characters. **Reinstate** brings it back. Suspending doesn't delete anything.

## 3. Completeness: amber and green

The listing list and the listing page show a completeness marker for each business profile:

- **Green (tick, "complete")**: every check passes.
- **Amber (alert icon, "incomplete")**: one or more checks fail. The page shows "*n* of *m* done" and lists what is missing.

The checks are:
- business name and category
- SSM number, if the business is registered
- state or region
- address
- representative
- description of at least 30 characters, plus a headline of at least 10
- at least one link
- at least one service
- at least one approved document

**The marker is information only.** It doesn't block or change any decision. You can approve an amber profile if you judge it fit. Usually, though, ask for changes and name the missing items in your reason.

## 4. Research review queue

This is where opportunity research (programmes, events, tenders and so on) is checked before members see it. To open it, go to **Program → Operasi bantuan perniagaan → Research review queue**, or to `/admin/business-help/research`.

- Use **Category** and **Status** to narrow the list, then click **Filter**. The statuses are:
  - awaiting_verification
  - verified
  - published
  - duplicate
  - rejected
  - expired
- For each record, open its official source links before deciding.
- In **Decision**, choose one of these:
  - **Evidence verified**
  - **Duplicate**
  - **Reject**
  - **Expired**
- Fill in **Reason and official evidence checked**. Publishing also needs **Review valid through**, a Malaysia date.
- Click **Record decision**. Wait for the page to update before you leave or reload, or the decision may not be saved.
- Publication needs a second admin. The person who verified the evidence can't also publish it.
- **Provider rule:** only `government` and `government_backed_bank` providers can be newly published (database guard, migration 333). Records that are already published aren't affected and can still be rejected. Reject private-organiser records with a reason, for example "Removed: private organiser, not a government or government-backed programme (owner decision)".
- **Official action links** further down the page are approved separately. Check the destination, year, role and deadline before approving one.

## 5. If something goes wrong

- Every admin decision is recorded under **Log audit**.
- Report errors to the platform owner, with the page address and the time. Don't share screenshots that show other people's personal data.
