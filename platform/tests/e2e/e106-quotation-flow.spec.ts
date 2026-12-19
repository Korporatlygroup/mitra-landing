import { expect, test } from '@playwright/test';
import { acceptQuotation, backToConversation, fillBookingTerms, dl, openQuoteEditor } from './support/deals-ui';
import { seedDemo, type DemoData } from './support/demo-seed';
import { sql, uniq } from './support/db';
import { msg } from './support/i18n';
import { freshContext, loginUi } from './support/ui';

// E106 quotation flow fixes: a buyer enquires from a business profile, the seller quotes from the conversation, the buyer opens the
// notification, checks that the figures add up, sends a message with several lines and accepts.
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let demo: DemoData;
const shot = (p: import('@playwright/test').Page, name: string) => p.screenshot({ path: `docs/qa-evidence-quotation/${test.info().project.name}-${name}.png`, fullPage: true });
test.beforeAll(async () => { test.setTimeout(900_000); demo = await seedDemo(); });

test('E106 enquiry, quotation with full totals, notification link, multi-line message and acceptance', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const buyer = demo.buyers[1]!;
  const biz = demo.businesses[0]!;
  const topic = uniq('E106 cartons');

  // buyer enquires from the business profile
  await loginUi(page, buyer.user, 'en');
  await page.goto('/en/directory');
  await page.locator('#q').fill('packaging');
  await page.getByRole('button', { name: msg('en', 'dir.search'), exact: true }).click();
  await page.locator('a.lcard-link').filter({ hasText: biz.name }).first().click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: msg('en', 'dir2.send'), exact: true }).first().click();
  await page.locator('#enq-topic').fill(topic);
  await page.locator('#enq-details').fill('Please quote for 100 printed cartons.');
  await page.locator('form:has(#enq-topic) button[type=submit]').click();
  await expect.poll(async () => (await sql('select 1 from public.enquiries where topic like $1', [`%${topic}%`])).length).toBe(1);
  const enquiryId = String((await sql<{ id: string }>('select id from public.enquiries where topic like $1', [`%${topic}%`]))[0]!.id);
  const url = `/en/enquiries/${enquiryId}`;

  // seller quotes from the conversation
  const sctx = await freshContext(browser, page);
  const sp = await sctx.newPage();
  await loginUi(sp, biz.owner, 'en');
  await sp.goto(url);
  await openQuoteEditor(sp);
  await sp.locator('#scope').fill('100 printed cartons');
  await sp.locator('#description1').fill('Printed carton');
  await sp.locator('#quantity1').fill('100');
  await sp.locator('#unit1').fill('pieces');
  await sp.locator('#unitPrice1').fill('2.50');
  await sp.locator('#deliveryFee').fill('20');
  await sp.locator('#taxAmount').fill('16.2');
  await sp.locator('#taxTreatment').fill('SST added to goods');
  await sp.locator('#deliveryTiming').fill('Within two weeks');
  await sp.locator('#validUntil').fill(inDays(7));
  await fillBookingTerms(sp);

  // a validation error keeps what was typed
  await sp.locator('#unitPrice1').fill('abc');
  await sp.getByRole('button', { name: msg('en', 'p4.saveDraft') }).click();
  await expect(sp.getByRole('dialog').getByRole('alert')).toBeVisible();
  await expect(sp.locator('#scope')).toHaveValue('100 printed cartons');
  await expect(sp.locator('#unitPrice1')).toHaveValue('abc');
  await sp.locator('#unitPrice1').fill('2.50');
  await sp.getByRole('button', { name: msg('en', 'p4.saveDraft') }).click();
  await expect(sp.getByRole('dialog').locator('.qcard-total')).toContainText('MYR 286.20');

  // unsaved edits block Send until they are saved
  const send = sp.getByRole('button', { name: msg('en', 'p4.sendQuote') });
  await sp.locator('#scope').fill('100 printed cartons, two colours');
  await expect(send).toBeDisabled();
  await expect(sp.getByRole('dialog')).toContainText(dl('unsavedChanges'));
  await sp.getByRole('button', { name: msg('en', 'p4.saveDraft') }).click();
  await expect(send).toBeEnabled();
  await shot(sp, '01-seller-quotation-draft');
  await send.click();
  await expect(sp.locator('main .qcard')).toHaveCount(1);

  // buyer opens the notification and reviews the totals
  await page.goto('/en/notifications');
  await page.locator('li.nrow').filter({ hasText: msg('en', 'notifications.kinds.quote_sent') }).first()
    .getByRole('link', { name: msg('en', 'notifications.open') }).click();
  await expect(page).toHaveURL(/\/en\/enquiries\/quotation\//);
  const card = page.locator('main .qdoc');
  for (const text of [dl('quoteSubtotal'), 'MYR 250.00', dl('quoteDeliveryFee'), 'MYR 20.00', dl('quoteTax'), 'MYR 16.20', 'SST added to goods', 'MYR 286.20']) {
    await expect(card).toContainText(text);
  }

  await shot(page, '02-buyer-reviews-quotation');

  // a message with several lines
  await backToConversation(page);
  await page.locator('#reply-body').fill('Thank you.\nPlease deliver in the morning.');
  await page.getByRole('button', { name: dl('send') }).click();
  await expect(page.locator('main .bub').filter({ hasText: 'Please deliver in the morning.' })).toBeVisible();

  // accept: the agreement shows the same figures, and the conversation no longer waits for the customer
  await acceptQuotation(page);
  await expect(page.locator('main')).toContainText(dl('ev_order_created'));
  const order = (await sql<{ id: string; total: string }>('select id,total::text from public.orders where enquiry_id=$1', [enquiryId]))[0]!;
  expect(order.total).toBe('286.20');
  expect((await sql<{ status: string }>('select status from public.enquiries where id=$1', [enquiryId]))[0]!.status).toBe('awaiting_seller');
  await page.goto(`/en/orders/${order.id}`);
  for (const text of ['MYR 250.00', 'MYR 20.00', 'MYR 16.20', 'MYR 286.20']) await expect(page.locator('main')).toContainText(text);
  await shot(page, '03-agreed-order');
  await sctx.close();
});
