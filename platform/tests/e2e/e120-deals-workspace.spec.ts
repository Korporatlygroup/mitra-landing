import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { createOrgAs, createUser, signedClient, sql, uniq } from './support/db';
import { acceptQuotation, backToConversation, daysAhead, dl, openQuotation, requestChanges } from './support/deals-ui';
import { msg } from './support/i18n';
import { freshContext, loginUi } from './support/ui';

// E120 The conversation shows a compact quotation preview; the full quotation is its own page and the only place to answer it.
// The agreement always equals the exact accepted version, an old or withdrawn version can never be accepted, and one acceptance makes one agreement.
const u = (key: string, v?: Record<string, string>) => msg('en', `uiDeal.${key}`, v);
type Terms = { date: string; deposit: string; canc: string; price: string };

async function setup(prefix: string) {
  const seller = await createBusinessOwner(`${prefix}-seller`);
  const buyer = await createUser(`${prefix}-buyer`);
  const buyerOrg = await createOrgAs(buyer, 'buyer', `Synthetic ${uniq(prefix)} buyer`);
  const enquiryId = String((await sql<{ id: string }>(
    `insert into public.enquiries(buyer_org_id,seller_org_id,origin,topic,opened_by_org_id,created_by) values($1,$2,'listing','Catering for a company event',$1,$3) returning id`,
    [buyerOrg, seller.orgId, buyer.id]))[0]!.id);
  const sc = (await signedClient(seller.owner)).client;
  const bc = (await signedClient(buyer)).client;
  const head = async () => (await sql<{ id: string; version: number; status: string; current_version_id: string }>('select id,version,status,current_version_id from public.quotations where enquiry_id=$1', [enquiryId]))[0];
  /** Seller saves and sends one version through the same RPCs as the app. `terms: null` sends a quotation without booking terms, as before they existed. */
  const send = async (terms: Terms | null) => {
    const q = await head();
    const draft = { currency: 'MYR', scope: 'Lunch buffet for 40 guests', exclusions: '', tax_treatment: 'No tax charged', delivery_timing: 'Two hours before', terms: '', valid_until: `${daysAhead(7)}T23:59:59+08:00`,
      delivery_fee: '0.00', tax_amount: '0.00', lines: [{ description: 'Buffet', quantity: '1', unit: 'event', unit_price: terms?.price ?? '500.00' }],
      ...(terms ? { booking_date: terms.date, completion_by: '', deposit_terms: terms.deposit, cancellation_option: terms.canc, cancellation_text: '' } : {}) };
    const s = await sc.rpc('save_quote_draft', { p_enquiry: enquiryId, p_draft: draft, p_expected_version: q?.version ?? 0 });
    expect(s.error).toBeNull();
    const h = (await head())!;
    const r = await sc.rpc('send_quote_version', { p_quotation: h.id, p_expected_version: h.version });
    expect(r.error).toBeNull();
    return String(r.data);
  };
  const tryAccept = async (versionId: string) => {
    const h = (await head())!;
    return (await bc.rpc('respond_to_quote', { p_quotation: h.id, p_version: versionId, p_action: 'accept', p_reason: null, p_expected_version: h.version })).error?.message ?? null;
  };
  const orders = () => sql<{ id: string; quote_version_id: string }>('select id,quote_version_id from public.orders where enquiry_id=$1', [enquiryId]);
  return { seller, buyer, sc, enquiryId, url: `/en/enquiries/${enquiryId}`, head, send, tryAccept, orders };
}
const noOverflow = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test('E120 preview, full quotation, accept: the agreement shows the same terms and links to the accepted version', async ({ page }) => {
  test.setTimeout(240_000);
  const s = await setup('d120');
  const v1 = await s.send({ date: daysAhead(30), deposit: 'RM 100 one week before', canc: 'free_7d', price: '500.00' });
  await loginUi(page, s.buyer, 'en');

  // unread: the new quotation is counted in the list, and opening the conversation clears it
  await page.goto('/en/enquiries');
  await expect(page.locator('.chat', { hasText: 'Catering for a company event' }).locator('.chat-new')).toBeVisible();
  await page.goto(s.url);
  await expect.poll(async () => Number((await sql<{ n: string }>(`select count(*) n from public.notifications where user_id=$1 and read_at is null`, [s.buyer.id]))[0]!.n)).toBe(0);

  // the preview is one keyboard-reachable link with the total, and holds neither the terms nor any action
  const card = page.locator('.msg-body .qcard');
  await expect(card).toContainText('MYR 500.00');
  await expect(card).toContainText(u('viewQuotation'));
  await expect(card.getByTestId('booking-terms')).toHaveCount(0);
  await expect(page.getByRole('button', { name: dl('accept') })).toHaveCount(0);
  await noOverflow(page);
  await page.waitForLoadState('networkidle');
  await card.focus();
  await page.keyboard.press('Enter');

  const doc = page.locator('.qdoc[data-quote-status=sent]');
  await expect(doc.getByTestId('booking-terms')).toContainText('RM 100 one week before');
  await expect(page.locator('.qact')).toContainText(u('notPayment'));
  await noOverflow(page);
  await backToConversation(page);
  await acceptQuotation(page);
  await expect(page.locator('main')).toContainText(dl('ev_order_created'));

  const o = await s.orders();
  expect(o).toHaveLength(1);
  expect(o[0]!.quote_version_id).toBe(v1);
  await page.goto(`/en/orders/${o[0]!.id}`);
  await expect(page.getByTestId('booking-terms')).toContainText('RM 100 one week before');
  await expect(page.locator('.otl-step.is-done')).toHaveCount(1);
  await expect(page.locator('.otl-step.is-current')).toHaveCount(1);
  await noOverflow(page);
  await page.getByRole('link', { name: new RegExp(u('version', { n: '1' })) }).click();
  await expect(page.locator('.qdoc[data-quote-status=accepted]')).toBeVisible();

  // a second acceptance is refused and never makes a second agreement
  expect(await s.tryAccept(v1)).toContain('stale_version');
  expect(await s.orders()).toHaveLength(1);
});

test('E120 revision: only the newest version can be accepted, and the agreement equals it field by field', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const s = await setup('d120b');
  const v1 = await s.send({ date: daysAhead(30), deposit: '30% two weeks before', canc: 'no_cancel', price: '500.00' });
  await loginUi(page, s.buyer, 'en');
  await page.goto(s.url);
  await requestChanges(page, 'One week later please, smaller deposit.');
  await expect(page.locator('.bub', { hasText: 'One week later please' })).toBeVisible();

  // the seller reaches the editor from the full quotation
  const sctx = await freshContext(browser, page);
  const sp = await sctx.newPage();
  await loginUi(sp, s.seller.owner, 'en');
  await sp.goto(`/en/enquiries/quotation/${(await s.head())!.id}`);
  await sp.getByRole('link', { name: u('revise') }).click();
  await expect(sp.getByRole('dialog')).toBeVisible();
  await sctx.close();

  const v2 = await s.send({ date: daysAhead(37), deposit: '10% one week before', canc: 'free_7d', price: '450.00' });
  expect(await s.tryAccept(v1)).toContain('stale_version');
  expect(await s.orders()).toHaveLength(0);

  // version 1 says it was replaced (not "withdrawn"), can be read, and offers no action
  await page.reload();
  const old = page.locator('.msg-body .qcard[data-quote-status=outdated]');
  await expect(old).toContainText(u('replacedBy', { n: '2' }));
  await expect(old).not.toContainText(dl('qs_withdrawn'));
  await openQuotation(page, 'outdated');
  await expect(page.locator('.qdoc')).toContainText('30% two weeks before');
  await expect(page.getByRole('button', { name: dl('accept') })).toHaveCount(0);
  await backToConversation(page);
  await acceptQuotation(page);

  const same = (await sql<Record<string, boolean>>(
    `select o.quote_version_id=$2 and q.accepted_version_id=$2 as version, o.total=v.total as total, o.scope_text=v.scope_text as scope, o.service_date=v.booking_date as date,
       o.deposit_note=v.deposit_terms as deposit, o.completion_by is not distinct from v.completion_by as finish, o.cancellation_option=v.cancellation_option as cancellation,
       o.delivery_timing=v.delivery_timing as timing, o.terms_locked as locked
     from public.orders o join public.quotations q on q.id=o.quotation_id join public.quotation_versions v on v.id=$2 where o.enquiry_id=$1`, [s.enquiryId, v2]))[0]!;
  expect(Object.entries(same).filter(([, ok]) => !ok)).toEqual([]);
  await page.goto(`/en/orders/${(await s.orders())[0]!.id}`);
  await expect(page.getByTestId('booking-terms')).toContainText('10% one week before');
  await expect(page.locator('main')).not.toContainText('30% two weeks before');
});

test('E120 a withdrawn quotation cannot be accepted; terms added after acceptance are labelled as such', async ({ page }) => {
  test.setTimeout(240_000);
  const s = await setup('d120c');
  const v1 = await s.send({ date: daysAhead(30), deposit: 'No deposit', canc: 'free_7d', price: '500.00' });
  const h = (await s.head())!;
  expect((await s.sc.rpc('withdraw_quote', { p_quotation: h.id, p_expected_version: h.version })).error).toBeNull();
  expect(await s.tryAccept(v1)).toContain('stale_version');
  expect(await s.orders()).toHaveLength(0);
  await loginUi(page, s.buyer, 'en');
  await page.goto(`/en/enquiries/quotation/${h.id}`);
  await expect(page.locator('.qdoc[data-quote-status=withdrawn]')).toBeVisible();
  await expect(page.getByRole('button', { name: dl('accept') })).toHaveCount(0);

  // a quotation without booking terms (possible only outside the app's editor): what the seller adds later is marked as not accepted
  const v2 = await s.send(null);
  expect(await s.tryAccept(v2)).toBeNull();
  const o = (await s.orders())[0]!;
  expect((await s.sc.rpc('set_order_details', { p_order: o.id, p_service_date: daysAhead(40), p_deposit_note: 'RM 50 in advance' })).error).toBeNull();
  await page.goto(`/en/orders/${o.id}`);
  await expect(page.locator('.dorder-legacy')).toContainText('RM 50 in advance');
  await expect(page.locator('.dorder-legacy')).toContainText(u('legacyTerms'));
});
