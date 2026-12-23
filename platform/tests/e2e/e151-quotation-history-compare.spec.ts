import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { createOrgAs, createUser, signedClient, sql, uniq } from './support/db';
import { daysAhead, dl } from './support/deals-ui';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, freshContext, loginUi } from './support/ui';

// E151 The quotation page shows its status history and compares two versions; the conversation shows loading-safe, separate list/thread views.
// With E2E_SHOTS_DIR set (local evidence only) it also saves screenshots at 1440 and 390 wide.
const shots = process.env.E2E_SHOTS_DIR;
const shotBoth = async (page: Page, name: string) => {
  if (!shots || test.info().project.name !== 'desktop') return;
  const keep = page.viewportSize();
  for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shots}/after-${name}-${w}.png`, fullPage: true });
  }
  if (keep) await page.setViewportSize(keep);
};

test('E151 status history and version comparison; mobile list and thread are separate views', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const seller = await createBusinessOwner('d151-seller');
  const buyer = await createUser('d151-buyer');
  const buyerOrg = await createOrgAs(buyer, 'buyer', `Synthetic ${uniq('d151')} buyer`);
  const enquiryId = String((await sql<{ id: string }>(
    `insert into public.enquiries(buyer_org_id,seller_org_id,origin,topic,opened_by_org_id,created_by) values($1,$2,'listing','Office catering for a launch',$1,$3) returning id`,
    [buyerOrg, seller.orgId, buyer.id]))[0]!.id);
  const sc = (await signedClient(seller.owner)).client;
  const head = async () => (await sql<{ id: string; version: number }>('select id,version from public.quotations where enquiry_id=$1', [enquiryId]))[0];
  const send = async (price: string, delivery: string) => {
    const q = await head();
    const draft = { currency: 'MYR', scope: 'Lunch buffet for 40 guests', exclusions: '', tax_treatment: 'No tax charged', delivery_timing: delivery, terms: '', valid_until: `${daysAhead(7)}T23:59:59+08:00`,
      delivery_fee: '0.00', tax_amount: '0.00', lines: [{ description: 'Buffet', quantity: '1', unit: 'event', unit_price: price }],
      booking_date: daysAhead(30), completion_by: '', deposit_terms: 'No deposit', cancellation_option: 'free_7d', cancellation_text: '' };
    expect((await sc.rpc('save_quote_draft', { p_enquiry: enquiryId, p_draft: draft, p_expected_version: q?.version ?? 0 })).error).toBeNull();
    const h = (await head())!;
    const r = await sc.rpc('send_quote_version', { p_quotation: h.id, p_expected_version: h.version });
    expect(r.error).toBeNull();
    return String(r.data);
  };
  const v1 = await send('500.00', 'Two hours before');
  // the buyer asks for changes (the only way a sent quotation is reopened), then the seller sends version 2
  const bc = (await signedClient(buyer)).client;
  const h1 = (await head())!;
  expect((await bc.rpc('respond_to_quote', { p_quotation: h1.id, p_version: v1, p_action: 'request_revision', p_reason: 'Please lower the price', p_expected_version: h1.version })).error).toBeNull();
  await send('450.00', 'One hour before');
  const qid = (await head())!.id;

  await loginUi(page, buyer, 'en');
  await page.goto('/en/enquiries');
  await shotBoth(page, 'inbox');
  // the conversation search hides rows that do not match and brings them back when cleared
  await page.waitForLoadState('networkidle');
  await page.locator('#chat-q').fill('zzzz-no-match');
  await expect(page.locator('.chat:visible')).toHaveCount(0);
  await page.locator('#chat-q').fill('catering');
  await expect(page.locator('.chat:visible')).toHaveCount(1);
  await page.locator('#chat-q').fill('');
  await page.goto(`/en/enquiries/${enquiryId}`);
  await expect(page.locator('.msg-body .qcard')).toHaveCount(2);
  await page.locator('#reply-body').fill('Thank you, can you do Friday?');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: dl('send'), exact: true }).click();
  await expect(page.locator('.bub.me')).toBeVisible();
  await shotBoth(page, 'thread-quotation-cards');

  // detail page: breadcrumb, status shown once as words, history lists both sends
  await page.goto(`/en/enquiries/quotation/${qid}`);
  await expect(page.getByRole('navigation', { name: dl('crumbLabel') })).toBeVisible();
  await expect(page.locator('.qhist-list li')).toHaveCount(3);
  // the progress tracker: three things that happened, then who the offer waits for
  await expect(page.locator('.qtrack li')).toHaveCount(4);
  await expect(page.locator('.qtrack [aria-current=step]')).toHaveText(dl('qtWaitBuyer'));
  await expectNoHorizontalScroll(page);
  await shotBoth(page, 'quotation-detail');

  // comparison: current version against version 1; the changed rows are marked
  await page.getByRole('link', { name: msg('en', 'deals.qcCompare', { n: '1' }) }).click();
  const cmp = page.locator('.qcmp');
  await expect(cmp).toContainText('MYR 450.00');
  await expect(cmp).toContainText('MYR 500.00');
  await expect(cmp).toContainText(dl('qcChanged'));
  await expectNoHorizontalScroll(page);
  await shotBoth(page, 'quotation-compare');
  await page.getByRole('link', { name: dl('qcStop') }).click();
  await expect(page.locator('.qcmp')).toHaveCount(0);
  expect(v1).toBeTruthy();

  // mobile: the list and the thread are separate views joined by a back link
  if (test.info().project.name === 'mobile') {
    await page.goto(`/en/enquiries/${enquiryId}`);
    await expect(page.locator('.dw-list')).toBeHidden();
    await page.locator('.dw-back').click();
    await expect(page).toHaveURL(/\/en\/enquiries$/);
    await expect(page.locator('.dw-thread')).toBeHidden();
  }

  // the buyer asks for changes again, so the seller can revise
  const h2 = (await sql<{ id: string; version: number; current_version_id: string }>('select id,version,current_version_id from public.quotations where enquiry_id=$1', [enquiryId]))[0]!;
  expect((await bc.rpc('respond_to_quote', { p_quotation: h2.id, p_version: h2.current_version_id, p_action: 'request_revision', p_reason: 'One more change', p_expected_version: h2.version })).error).toBeNull();
  // the seller sees the editor with its save bar in reach
  const sctx = await freshContext(browser, page);
  const sp = await sctx.newPage();
  await loginUi(sp, seller.owner, 'en');
  await sp.goto(`/en/enquiries/${enquiryId}?edit=1`);
  await expect(sp.getByRole('dialog')).toBeVisible();
  await shotBoth(sp, 'quote-editor');
  await sp.getByRole('dialog').getByRole('button', { name: msg('en', 'p4.saveDraft') }).click();
  await expect(sp.getByRole('dialog').getByRole('button', { name: msg('en', 'p4.saveDraft') })).toBeInViewport();
  await sctx.close();
});
