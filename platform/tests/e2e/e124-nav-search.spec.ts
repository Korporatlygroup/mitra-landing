import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { createBusinessOwner } from './support/biz';
import { createOrgAs, createUser, sql } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

const t = (k: string, v?: Record<string, string>) => msg('en', k, v);
const axe = async (page: Page, label: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};

test('E124 desktop: grouped side menu, one current entry, skip link, switching business keeps the page', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'desktop side menu');
  const { owner, orgId } = await createBusinessOwner('e124');
  const second = `Second ${randomBytes(3).toString('hex')}`;
  const secondId = await createOrgAs(owner, 'business', second);
  await loginUi(page, owner);
  await page.goto(`/en/orgs/${orgId}/business/products`);
  await page.waitForLoadState('networkidle');

  const nav = page.getByRole('navigation', { name: t('ws.workspace') });
  for (const g of ['ws.menu.sMain', 'deals.nav.work', 'ws.menu.sBusiness', 'ws.menu.sSupport', 'ws.menu.sAccount']) await expect(nav.getByRole('list', { name: t(g) })).toBeVisible();
  const work = nav.getByRole('list', { name: t('deals.nav.work') });
  await expect(work.getByRole('link')).toHaveText([t('uiNav.buyOnInok'), t('deals.nav.findCustomers'), t('deals.nav.buyWholesale'), t('deals.nav.myDeals')]);
  const hrefs = await nav.getByRole('link').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
  expect(new Set(hrefs).size).toBe(hrefs.length);
  await expect(nav.locator('[aria-current=page]')).toHaveText(t('ws.menu.products'));
  await axe(page, 'business shell');

  // The first Tab stop skips the menus.
  await page.locator('body').press('Tab');
  await expect(page.getByRole('link', { name: t('uiNav.top.skip') })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ws-content')).toBeFocused();

  // Switching business: the same section of the other business; Esc closes the panel and returns focus.
  const sw = page.locator('.org-btn-top');
  await sw.click();
  await page.locator('.org-menu').getByRole('button', { name: new RegExp(second) }).focus();
  await page.keyboard.press('Escape');
  await expect(sw).toBeFocused();
  await sw.click();
  await page.locator('.org-menu').getByRole('button', { name: new RegExp(second) }).click();
  await expect(page).toHaveURL(new RegExp(`/en/orgs/${secondId}/business/products$`));
  await expect(sw).toContainText(second);

  // Account menu: arrow keys.
  await page.getByRole('button', { name: t('ws.accountMenu') }).click();
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: t('nav.signOut') })).toBeFocused();
});

test('E124 phone: the menu is a modal drawer, the tab bar covers buying, selling and messages', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone drawer');
  const { owner, orgId, orgName } = await createBusinessOwner('e124m');
  await loginUi(page, owner);
  await page.goto('/en/notifications');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#ws-side')).not.toBeInViewport();
  const tabs = page.getByRole('navigation', { name: t('ws.tabs') });
  await expect(tabs.getByRole('link')).toHaveText([t('ws.tabHome'), t('uiNav.tabBuy'), t('uiNav.tabSell'), t('ws.tabMessages')]);
  await expect(page.getByRole('button', { name: t('uiNav.top.bellNone') })).toBeVisible();
  await expectNoHorizontalScroll(page);

  const more = tabs.getByRole('button', { name: t('ws.tabMore') });
  await more.click();
  const drawer = page.getByRole('dialog', { name: t('ws.workspace') });
  await expect(drawer.getByRole('button', { name: t('uiNav.top.closeMenu') })).toBeFocused();
  await expect(drawer.getByRole('button', { name: new RegExp(orgName) })).toBeVisible();
  await axe(page, 'drawer');
  await page.keyboard.press('Shift+Tab'); // wraps inside the drawer
  expect(await drawer.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(more).toBeFocused();

  await more.click();
  // Manage listings points at /listings (added by uiux/business; not on this branch yet, so only the link is checked).
  await expect(drawer.getByRole('link', { name: t('ws.menu.listing'), exact: true })).toHaveAttribute('href', new RegExp(`/orgs/${orgId}/business/listings$`));
  await drawer.getByRole('link', { name: t('ws.menu.profileEdit'), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/orgs/${orgId}/business/listing$`));
  await expect(drawer).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test('E124 search groups public results and never shows private records', async ({ page, browser }, info) => {
  test.skip(info.project.name === 'mobile', 'database visibility does not depend on the screen');
  test.setTimeout(180_000);
  const tag = `zq${randomBytes(4).toString('hex')}`;
  const other = await createBusinessOwner('e124o');
  const otherBuyer = await createUser('e124ob');
  const otherBuyerOrg = await createOrgAs(otherBuyer, 'buyer', 'E124 other buyer');
  const me = await createBusinessOwner('e124s');
  const [cat] = await sql<{ id: string }>(`select id from public.business_categories order by sort limit 1`);
  const post = randomUUID();
  const prog = randomUUID();
  const reqPrivate = randomUUID();
  // Private records of other people, all carrying the same unusual word.
  await sql(`insert into public.business_profiles (org_id, business_name, category_id, state) values ($1, $2, $3, 'Selangor')`, [other.orgId, `${tag} draft shop`, cat!.id]);
  await sql(
    `insert into public.business_listings (org_id, slug, live_status, live_name, live_category_id, live_state, live_headline, live_description, draft) values ($1, $2, 'unpublished', $3, $4, 'Selangor', 'Headline', 'Description', $5)`,
    [other.orgId, `${tag}-shop`, `${tag} draft shop`, cat!.id, JSON.stringify({ name: `${tag} draft shop` })],
  );
  await sql(`insert into public.biz_products (org_id, name, status) values ($1, $2, 'draft')`, [other.orgId, `${tag} draft product`]);
  await sql(
    `insert into public.buyer_requests (id, buyer_org_id, created_by, category_id, title, description, target_state, status, submitted_at, expires_at) values ($1, $2, $3, $4, $5, 'Private request text', 'Selangor', 'open', now(), now() + interval '10 days')`,
    [reqPrivate, otherBuyerOrg, otherBuyer.id, cat!.id, `${tag} private request`],
  );
  await sql(
    `insert into public.enquiries (buyer_org_id, seller_org_id, origin, topic, opening_note, opened_by_org_id, created_by) values ($1, $2, (enum_range(null::public.enquiry_origin))[1], $3, 'note', $1, $4)`,
    [otherBuyerOrg, other.orgId, `${tag} private enquiry`, otherBuyer.id],
  );
  await sql(`insert into public.news_posts (id, slug, title, summary, body, category, language, status) values ($1, $2, $3, 'A draft summary for testing', 'A draft body for testing', 'community', 'en', 'draft')`, [post, `${tag}-article`, `${tag} draft article`]);
  await sql(
    `insert into public.gov_programmes (id, source_id, agency_id, external_key, slug, name, current_version_id, publication_state)
     select $1, p.source_id, p.agency_id, $2, $2, $3, p.current_version_id, 'hidden' from public.gov_programmes p where p.current_version_id is not null limit 1`,
    [prog, `${tag}-programme`, `${tag} hidden programme`],
  );
  try {
    await loginUi(page, me.owner);
    const search = async (p: Page) => {
      await p.goto(`/en/search?q=${tag}`);
      await p.waitForLoadState('networkidle');
    };
    await search(page);
    await expect(page.getByText(t('uiNav.search.none', { q: tag }))).toBeVisible();
    await expect(page.locator('[data-group]')).toHaveCount(0);
    expect(await page.content()).not.toContain(`${tag} `); // not in the markup or the page data either

    // The owner of the private records does find their own (so the search really looks for them).
    const ctx = await browser.newContext();
    const op = await ctx.newPage();
    await loginUi(op, other.owner);
    await search(op);
    await expect(op.locator('[data-group=own]')).toContainText(`${tag} draft product`);
    await expect(op.locator('[data-group=requests]')).toContainText(`${tag} private enquiry`);
    await expect(op.locator('[data-group=requests]')).not.toContainText(`${tag} private request`); // a seller who was not invited does not learn about the request
    await expect(op.locator('[data-group=businesses], [data-group=articles], [data-group=programmes]')).toHaveCount(0);
    await ctx.close();

    // Once published, the same records appear to everyone in their own groups.
    await sql(`update public.business_listings set live_status = 'published', published_at = now(), live_version = 1 where org_id = $1`, [other.orgId]);
    await sql(`update public.news_posts set status = 'published', publish_at = now() - interval '1 minute' where id = $1`, [post]);
    await sql(`update public.gov_programmes set publication_state = 'published' where id = $1`, [prog]);
    await search(page);
    await expect(page.locator('[data-group=businesses]')).toContainText(`${tag} draft shop`);
    await expect(page.locator('[data-group=articles]')).toContainText(`${tag} draft article`);
    await expect(page.locator('[data-group=programmes]')).toContainText(`${tag} hidden programme`);
    await expect(page.locator('[data-group=own], [data-group=requests]')).toHaveCount(0);
    await axe(page, 'search results');
  } finally {
    await sql(`delete from public.gov_programmes where id = $1`, [prog]);
    await sql(`delete from public.news_posts where id = $1`, [post]);
    await sql(`update public.business_listings set live_status = 'unpublished' where org_id = $1`, [other.orgId]);
  }
});
