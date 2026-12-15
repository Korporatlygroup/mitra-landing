import { expect, test } from '@playwright/test';
import { claimOf, claimSection, clickSend, createBusinessOwner, createReviewer, docsOf, gotoStep, jpegWithMetadata, onboardUi, orgPath, pngWithMetadata, reviewerGoto, smallPdf, uploadDoc } from './support/biz';
import { scanner } from './support/clamd-stub';
import { sql } from './support/db';
import { msg } from './support/i18n';
import { loginUi } from './support/ui';

const t = (k: string) => msg('en', k);
const CT = 'business_registration' as const;
/** E2E_NO_SCANNER=1 starts the app with no CLAMD_HOST (as production is today); otherwise the stub scanner is switched off. */
const NO_SCANNER = process.env.E2E_NO_SCANNER === '1';

test('E23b PDF, JPG and PNG are sent for review unscanned: pending for the admin, never approvable, downloadable or published', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const { owner, orgId, orgName } = await createBusinessOwner('e23b');
  await loginUi(page, owner);
  await onboardUi(page, 'en', orgId);
  await gotoStep(page, 'en', orgId, 5);
  if (!NO_SCANNER) await scanner.down();
  try {
    // The browser refuses a truncated file before anything is sent.
    const section = claimSection(page, CT);
    const cut = smallPdf('cut');
    await page.waitForLoadState('networkidle');
    await section.locator(`#file-${CT}`).setInputFiles({ ...cut, buffer: cut.buffer.subarray(0, 30) });
    await expect(section.getByRole('alert').filter({ hasText: t('errors.file_unsafe_content') })).toBeVisible();
    await section.getByRole('button', { name: t('ob.s5.upload'), exact: true }).click();
    expect(await section.locator(`#file-${CT}`).evaluate((el: HTMLInputElement) => el.validity.customError)).toBe(true);
    expect(await docsOf(orgId, CT)).toHaveLength(0);

    for (const file of [smallPdf('evidence'), jpegWithMetadata({ name: 'photo.jpg' }), pngWithMetadata({ name: 'scan.png' })]) {
      const slot = await uploadDoc(page, 'en', CT, file);
      await expect(slot, file.name).toContainText(t('documents.pendingScan'));
    }
    const docs = await docsOf(orgId, CT);
    expect(docs.map((d) => d.scan_status)).toEqual(['pending', 'pending', 'pending']);
    await expect(section.getByRole('link', { name: t('documents.download') })).toHaveCount(0);

    await clickSend(page, 'en', CT);
    await expect(page).toHaveURL(/\/verification\?sent=1$/);
    await expect(page.locator('main [role=status]').filter({ hasText: t('ver.sentPending') })).toBeVisible();
    await expect(claimSection(page, CT)).toContainText(t('claimStatus.submitted'));
    await expect(claimSection(page, CT)).toContainText(t('ver.sentPending'));
    if (NO_SCANNER) await expect(claimSection(page, CT)).toContainText(t('documents.noScanner'));
    await page.goto(orgPath('en', orgId));
    await expect(page.locator('main')).toContainText(t('claimStatus.submitted'));
    for (const d of docs) expect((await page.request.get(`/api/v1/documents/${d.id}`)).status()).toBe(404);

    const claim = (await claimOf(orgId, CT))!;
    const rv = await createReviewer('admin_review');
    const admin = await browser.newContext();
    const ap = await admin.newPage();
    await reviewerGoto(ap, rv, '/en/admin/verification');
    await expect(ap.locator('main')).toContainText(orgName);
    await ap.goto(`/en/admin/verification/${claim.id}`);
    await expect(ap.locator('main')).toContainText(t('documents.scanPending'));
    await expect(ap.locator('main')).toContainText(t('adminVer.evidenceWarning'));
    await expect(ap.locator('main')).toContainText(t('adminVer.approveBlocked'));
    await expect(ap.locator('#d-approve')).toBeDisabled();
    await expect(ap.locator('#d-reject')).toBeEnabled();
    await expect(ap.locator('#d-info')).toBeEnabled();
    await expect(ap.getByRole('link', { name: t('adminVer.download') })).toHaveCount(0);
    if (NO_SCANNER) {
      await expect(ap.locator('main')).toContainText(t('adminVer.noScanner'));
      await expect(ap.getByRole('button', { name: t('adminVer.scanNow') })).toHaveCount(0);
    }
    for (const d of docs) expect((await ap.request.get(`/api/v1/documents/${d.id}`)).status()).toBe(404);
    await admin.close();

    expect((await claimOf(orgId, CT))!.status).toBe('submitted');
    expect(await sql(`select 1 from public.business_listings where org_id = $1 and live_status <> 'unpublished'`, [orgId])).toHaveLength(0);
    expect((await docsOf(orgId, CT)).map((d) => d.scan_status)).toEqual(['pending', 'pending', 'pending']);
  } finally {
    if (!NO_SCANNER) await scanner.up();
    // Retire this test's files so they do not sit at the front of the shared rescan queue.
    await sql(`update public.verification_documents set removed_at = now() where org_id = $1`, [orgId]);
  }
});
