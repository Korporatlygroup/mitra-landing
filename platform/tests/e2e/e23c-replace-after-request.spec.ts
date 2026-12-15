import { expect, test } from '@playwright/test';
import { claimOf, claimSection, clickSend, createBusinessOwner, createReviewer, decideAs, docsOf, freshReviewerContext, gotoStep, onboardUi, smallPdf, uploadDoc } from './support/biz';
import { sql } from './support/db';
import { msg } from './support/i18n';
import { loginUi } from './support/ui';

const t = (k: string) => msg('en', k);
const CT = 'business_registration' as const;

// VA-01: after 5 files were sent and more information was requested, the owner can add a replacement and send again.
test('E23c send 5, request information, add a replacement, send again: 5 files go, history stays', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const { owner, orgId, orgName } = await createBusinessOwner('e23c');
  await loginUi(page, owner);
  await onboardUi(page, 'en', orgId, { name: orgName });
  await gotoStep(page, 'en', orgId, 5);
  for (let i = 0; i < 5; i++) {
    const slot = await uploadDoc(page, 'en', CT, smallPdf(`first-${i}`));
    await expect(slot).toContainText(t('documents.received'));
  }
  await clickSend(page, 'en', CT);
  await expect(page).toHaveURL(/\/business\/verification\?sent=1$/);
  const claim = (await claimOf(orgId, CT))!;
  const first = await docsOf(orgId, CT);
  expect(first).toHaveLength(5);

  const rv = await createReviewer('admin_review');
  const reviewer = await freshReviewerContext(browser, page);
  try {
    await decideAs(await reviewer.newPage(), rv, claim.id, 'request_info', 'Please replace the last page');
  } finally {
    await reviewer.close();
  }
  expect((await claimOf(orgId, CT))!.status).toBe('needs_info');

  await gotoStep(page, 'en', orgId, 5);
  const slot = await uploadDoc(page, 'en', CT, smallPdf('replacement'));
  await expect(slot).toContainText(t('documents.received'));
  await clickSend(page, 'en', CT, { resubmit: true, note: 'Replaced one file' });
  await expect(page).toHaveURL(/\/business\/verification\?sent=1$/);

  expect(await claimOf(orgId, CT)).toMatchObject({ status: 'submitted', version: 2 });
  const sentNow = await sql<{ n: number }>('select count(*)::int n from public.verification_claim_documents where claim_id = $1 and version = 2', [claim.id]);
  expect(sentNow[0]!.n).toBe(5);
  const all = await docsOf(orgId, CT);
  expect(all).toHaveLength(6);
  expect(all.every((d) => d.removed_at === null)).toBe(true);
  const v1 = await sql<{ n: number }>('select count(*)::int n from public.verification_claim_documents where claim_id = $1 and version = 1', [claim.id]);
  expect(v1[0]!.n).toBe(5);
  void claimSection;
});
