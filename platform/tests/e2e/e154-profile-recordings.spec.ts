import { expect, test, type Page } from '@playwright/test';
import { createReviewer, orgPath } from './support/biz';
import { msg } from './support/i18n';
import { approve, seedBusiness } from './support/profile-seed';
import { coverPng, logoPng, photoPng } from './support/synthetic-images';
import { loginUi } from './support/ui';

// E154: short screen recordings of the profile editor (upload and crop, preview, tabs). Only when ATLAS_VIDEO is set; otherwise skipped,
// so the normal suites do not record. The webm files land in Playwright's artifact folder and are copied out by the caller.
test.skip(!process.env.ATLAS_VIDEO, 'recording run only');
test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } }, viewport: { width: 1280, height: 800 } });

const t = (k: string, v?: Record<string, string>) => msg('en', k, v);
const pause = (page: Page, ms = 700) => page.waitForTimeout(ms);

async function seeded() {
  return seedBusiness({
    name: 'Kedai Kopi Mawar',
    category: 'food-beverage',
    state: 'Selangor',
    district: 'Petaling',
    headline: 'Freshly roasted coffee and traditional kuih, made daily',
    description: 'We roast small batches of coffee every morning and bake traditional kuih in our own kitchen in Petaling Jaya. Orders for offices, weddings and events are welcome.',
    links: { website: 'https://example.com/kopi-mawar', facebook: 'https://www.facebook.com/kopimawar' },
    hours: 'Mon-Fri 8am-6pm\nSat 8am-2pm',
    phone: '+60 3 5550 1234',
    services: [
      { name: 'Roasted coffee beans', description: 'House blends and single origin beans, roasted to order.' },
      { name: 'Event catering', description: 'Coffee station and kuih platters for up to 200 guests.' },
    ],
  });
}

test('R1 upload, crop and replace the cover, logo and a gallery photo', async ({ page }) => {
  test.setTimeout(180_000);
  const { owner, orgId } = await seeded();
  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  const brand = page.locator('#branding');
  await brand.scrollIntoViewIfNeeded();
  await pause(page, 900);
  const pick = async (name: string | RegExp, file: { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), brand.getByRole('button', { name }).first().click()]);
    await chooser.setFiles(file);
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('.crop-frame img')).toBeVisible();
    await pause(page, 900);
    // nudge the zoom so the crop is visibly adjusted
    await dialog.locator('input[type=range]').first().fill('1.4');
    await pause(page, 700);
    await dialog.getByRole('button', { name: t('dirx.cropUse') }).click();
    await expect(dialog).toBeHidden();
    await pause(page, 1200);
  };
  await pick(t('dirx.addCover'), { name: 'cover.png', mimeType: 'image/png', buffer: coverPng([152, 27, 64], [245, 166, 35]) });
  await pick(t('dirx.addLogo'), { name: 'logo.png', mimeType: 'image/png', buffer: logoPng([152, 27, 64], [245, 200, 120]) });
  await pick(t('dirx.addPhoto'), { name: 'p1.png', mimeType: 'image/png', buffer: photoPng([226, 232, 240], [110, 80, 60], [152, 27, 64]) });
  await pick(t('dirx.changeCover'), { name: 'cover2.png', mimeType: 'image/png', buffer: coverPng([30, 70, 90], [245, 166, 35]) });
  await pause(page, 1200);
});

test('R2 preview the public page before sending it: waiting images are marked, buttons are inert', async ({ page }) => {
  test.setTimeout(180_000);
  const { owner, orgId } = await seeded();
  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  const brand = page.locator('#branding');
  const [c1] = await Promise.all([page.waitForEvent('filechooser'), brand.getByRole('button', { name: t('dirx.addCover') }).click()]);
  await c1.setFiles({ name: 'cover.png', mimeType: 'image/png', buffer: coverPng([152, 27, 64], [245, 166, 35]) });
  await page.getByRole('dialog').getByRole('button', { name: t('dirx.cropUse') }).click();
  await expect(brand.locator('.brand-row[data-kind=banner]')).toContainText(t('dirx.statusWaiting'));
  const [c2] = await Promise.all([page.waitForEvent('filechooser'), brand.getByRole('button', { name: t('dirx.addLogo') }).click()]);
  await c2.setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: logoPng([152, 27, 64], [245, 200, 120]) });
  await page.getByRole('dialog').getByRole('button', { name: t('dirx.cropUse') }).click();
  await expect(brand.locator('.brand-row[data-kind=logo]')).toContainText(t('dirx.statusWaiting'));
  await pause(page, 900);
  await page.getByRole('link', { name: t('dirx.previewPublic') }).first().click();
  await expect(page.locator('.pf-head')).toBeVisible();
  await pause(page, 1500);
  await page.mouse.wheel(0, 500);
  await pause(page, 1200);
  await page.mouse.wheel(0, -500);
  await pause(page, 800);
  // then the same page after approval, as a visitor sees it
  const reviewer = await createReviewer('admin_review', 'e154r');
  await approve(owner, orgId, reviewer.id);
  await page.reload();
  await expect(page.locator('.pf-pend')).toHaveCount(0);
  await pause(page, 1200);
});

test('R3 business details: readiness checklist, completion bar and section tabs', async ({ page }) => {
  test.setTimeout(180_000);
  const { owner, orgId } = await seeded();
  await loginUi(page, owner, 'en');
  await page.goto(orgPath('en', orgId, '/360'));
  await pause(page, 1600);
  await page.locator('.biz-tasklist').scrollIntoViewIfNeeded();
  await pause(page, 1200);
  const tabs = page.locator('.biz-tabs a.biz-tab');
  const n = Math.min(await tabs.count(), 4);
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).hover();
    await pause(page, 350);
    await tabs.nth(i).click();
    await pause(page, 900);
  }
  await page.goto(orgPath('en', orgId, '/listing'));
  await pause(page, 900);
  await page.locator('#sec-about').scrollIntoViewIfNeeded();
  await page.locator('#headline').fill('Freshly roasted coffee and traditional kuih, made every day');
  await page.locator('#sec-about').getByRole('button', { name: t('dirx.sectionSave') }).click();
  await expect(page.locator('#sec-about').getByText(t('dirx.sectionSaved'))).toBeVisible();
  await pause(page, 1500);
});
