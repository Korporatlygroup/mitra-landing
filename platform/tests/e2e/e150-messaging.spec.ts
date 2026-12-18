import { expect, test, type Page } from '@playwright/test';
import { seedDemo, type DemoData } from './support/demo-seed';
import { daysAhead, dl, fillBookingTerms, openQuoteEditor } from './support/deals-ui';
import { sql, strongPassword, uniqEmail } from './support/db';
import { msg } from './support/i18n';
import { confirmEmailUi, expectNoHorizontalScroll, freshContext, loginUi, submitSignUp } from './support/ui';

// E150 "Message business": no form first. Signed-in opens (or reuses) the conversation; signed-out signs in or registers and lands in it.
// Plus the thread's day separator and the quotation editor's item rows and running estimate.
let demo: DemoData;
let slug: string;
test.beforeAll(async () => {
  test.setTimeout(900_000);
  demo = await seedDemo();
  slug = (await sql<{ slug: string }>('select slug from public.business_listings where org_id = $1', [demo.businesses[1]!.orgId]))[0]!.slug;
});

const THREAD = /\/en\/enquiries\/[0-9a-f-]{36}$/;
const openBetween = async (userId: string) =>
  sql<{ id: string }>(
    `select e.id from public.enquiries e join public.memberships m on m.org_id = e.buyer_org_id
     where m.user_id = $1 and e.seller_org_id = $2 and e.buyer_request_id is null and e.status <> 'closed'`,
    [userId, demo.businesses[1]!.orgId],
  );
const messageLink = (page: Page) => page.getByRole('link', { name: msg('en', 'dir2.messageBusiness'), exact: true }).first();
const shot = async (page: Page, name: string) => {
  const dir = process.env.E2E_SHOTS_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png`, fullPage: true });
};

test('E150 signed out: Message business, sign in, straight into the conversation; no duplicate afterwards', async ({ page }) => {
  test.setTimeout(300_000);
  const buyer = demo.buyers[0]!;
  await page.goto(`/en/directory/${slug}`);
  await messageLink(page).click();
  await expect(page).toHaveURL(/\/en\/login\?next=.*message/);
  await page.locator('#email').fill(buyer.user.email);
  await page.locator('#password').fill(buyer.user.password);
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(THREAD);
  const first = page.url();
  await expect(page.locator('#reply-body')).toBeVisible();
  await expect(page.locator('#enq-topic')).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await shot(page, 'thread-new');

  await page.waitForLoadState('networkidle');
  await page.locator('#reply-body').fill('Hello, do you deliver on Fridays?');
  await page.getByRole('button', { name: dl('send'), exact: true }).click();
  await expect(page.locator('.bub.me', { hasText: 'deliver on Fridays' })).toBeVisible();
  await expect(page.locator('.dsep').first()).toHaveText(dl('today'));
  await shot(page, 'thread-message');

  await page.goto(`/en/directory/${slug}`);
  await messageLink(page).click();
  await expect(page).toHaveURL(first);
  expect(await openBetween(buyer.user.id)).toHaveLength(1);
  await page.goto('/en/enquiries');
  await expect(page.locator('.chat').first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await shot(page, 'inbox');
});

test('E150 a new visitor registers from Message business and lands in that conversation', async ({ page }) => {
  test.setTimeout(300_000);
  const email = uniqEmail('e150-new');
  await page.goto(`/en/directory/${slug}`);
  await messageLink(page).click();
  await expect(page).toHaveURL(/\/en\/login\?next=/);
  await page.locator('main').getByRole('link', { name: msg('en', 'nav.signUp'), exact: true }).click();
  await expect(page).toHaveURL(/\/signup\?next=/);
  const next = new URL(page.url()).searchParams.get('next')!;
  expect(next).toBe(`/en/directory/${slug}/message`);
  await page.locator('#displayName').fill('E150 Newcomer');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(strongPassword());
  await page.locator('#acceptTerms').check();
  await page.locator('#acceptPrivacy').check();
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(/\/signup\/check-email$/);
  await confirmEmailUi(page, email);
  await expect(page).toHaveURL(THREAD);
  await expect(page.locator('#reply-body')).toBeVisible();
});

test('E150 the owner of the business cannot message themselves and is told why', async ({ page }) => {
  await loginUi(page, demo.businesses[1]!.owner, 'en');
  await page.goto(`/en/directory/${slug}/message`);
  await expect(page.getByText(msg('en', 'errors.same_organisation'))).toBeVisible();
});

test('E150 quotation editor: item rows are added on demand and the estimate follows the figures; list filters by status', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const buyer = demo.buyers[1]!;
  const seller = demo.businesses[1]!;
  await loginUi(page, buyer.user, 'en');
  await page.goto(`/en/directory/${slug}/message`);
  await expect(page).toHaveURL(THREAD);
  const url = page.url();
  const ctx = await freshContext(browser, page);
  const sp = await ctx.newPage();
  await loginUi(sp, seller.owner, 'en');
  await sp.goto(url);
  await openQuoteEditor(sp);
  const editor = sp.getByRole('dialog');
  await expect(editor.locator('#description2')).toBeHidden();
  await editor.locator('#description1').fill('Spice blend');
  await editor.locator('#quantity1').fill('100');
  await editor.locator('#unit1').fill('packs');
  await editor.locator('#unitPrice1').fill('2.50');
  await editor.getByRole('button', { name: dl('qeAddItem') }).click();
  await editor.locator('#description2').fill('Rice');
  await editor.locator('#quantity2').fill('2');
  await editor.locator('#unit2').fill('bags');
  await editor.locator('#unitPrice2').fill('10');
  await expect(editor.locator('.qe-est-total')).toContainText('MYR 270.00');
  await expectNoHorizontalScroll(sp);
  await shot(sp, 'quote-editor');
  await editor.locator('#scope').fill('Spices and rice');
  await editor.locator('#taxTreatment').fill('No tax');
  await editor.locator('#deliveryTiming').fill('Within one week');
  await editor.locator('#validUntil').fill(daysAhead(7));
  await fillBookingTerms(sp);
  await editor.getByRole('button', { name: msg('en', 'p4.saveDraft') }).click();
  await expect(editor.locator('.qcard-total')).toContainText('MYR 270.00');
  await sp.goto('/en/enquiries/quotation?status=draft');
  const filters = sp.getByRole('navigation', { name: dl('qfLabel') });
  await expect(filters.locator('[aria-current=page]')).toContainText(dl('qs_draft'));
  await expect(sp.locator('.rrow')).toHaveCount(1);
  await filters.getByRole('link', { name: new RegExp(`^${dl('qs_accepted')}`) }).click();
  await expect(sp.getByText(dl('qfNone'))).toBeVisible();
  await expectNoHorizontalScroll(sp);
  await shot(sp, 'quotations');
  await ctx.close();
});
