import { expect, test, type Page } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { addMitraMember, loginUi, openAdminWithMfa, openPublicMenu, submitSignUp } from './support/ui';
import { createUser, strongPassword, uniqEmail } from './support/db';
import { BASE_URL } from './support/env';
import { msg } from './support/i18n';
import { confirmLink, waitForMail } from './support/mail';

// E140 (NAV-001 onwards): moving between the public website (inok.my) and the app, and the redirects around signing in.
// The website is never really visited: every request to it is answered by a stub, so the test runs offline and writes nothing there.
const MAIN = (process.env.MAIN_SITE_URL || 'https://inok.my').replace(/\/+$/, '');
const LOCALES = ['en', 'ms', 'ta'] as const;

async function stubMainSite(page: Page) {
  await page.context().route(`${MAIN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Website stub</title><a href="${BASE_URL}/en/business-help">Business opportunities</a>`,
    }),
  );
}

const logo = (page: Page) => page.locator('a.logo:visible').first();
const openAccountMenu = (page: Page, locale: 'en' | 'ms' | 'ta' = 'en') => page.getByRole('button', { name: msg(locale, 'ws.accountMenu'), exact: true }).first().click();
const mainSiteItem = (page: Page, locale: 'en' | 'ms' | 'ta' = 'en') => page.getByRole('menuitem', { name: msg(locale, 'common.mainSite'), exact: true });
const pathOf = (page: Page) => new URL(page.url()).pathname;

test('E140 visitor: website to Business opportunities to the app, and the logo goes back to the website', async ({ page }) => {
  await stubMainSite(page);
  await page.goto(`${MAIN}/`);
  await page.getByRole('link', { name: 'Business opportunities' }).click();
  await expect(page).toHaveURL(`${BASE_URL}/en/business-help`);
  await logo(page).click();
  await expect(page).toHaveURL(`${MAIN}/`);
  await expect(page).toHaveTitle('Website stub');
});

test('E140 visitor: in every language the public pages and sign-in pages link the logo and footer to the website', async ({ page }) => {
  for (const l of LOCALES) {
    for (const p of ['', '/directory', '/business-help', '/news', '/login', '/signup', '/terms', '/no-such-page']) {
      await page.goto(`/${l}${p}`);
      await expect(logo(page), `${l}${p}`).toHaveAttribute('href', MAIN);
      await expect(page.locator('.pub-foot').getByRole('link', { name: msg(l, 'nav.home'), exact: true }), `${l}${p}`).toHaveAttribute('href', MAIN);
    }
    // The application home is still there for visitors.
    expect((await page.goto(`/${l}`))?.status()).toBe(200);
    await expect(page.locator('main h1')).toBeVisible();
  }
});

test('E140 member: the logo stays in the app, and the side menu and account menu offer the website', async ({ page }, info) => {
  await stubMainSite(page);
  const { owner, orgId } = await createBusinessOwner('e140');
  await loginUi(page, owner);

  // Workspace pages.
  await page.goto(`/en/orgs/${orgId}/business/products`);
  await page.waitForLoadState('networkidle');
  await expect(logo(page)).toHaveAttribute('href', '/en');
  await logo(page).click();
  await expect(page).toHaveURL(`${BASE_URL}/en`);

  // UAT-05: the side menu (a drawer on the phone) names the website itself, apart from the dashboard "Home".
  await page.waitForLoadState('networkidle');
  if (info.project.name === 'mobile') await page.getByRole('button', { name: msg('en', 'ws.openMenu'), exact: true }).first().click();
  const side = page.locator('aside.ws-side');
  await expect(side.getByRole('link', { name: msg('en', 'ws.menu.home'), exact: true })).toHaveAttribute('href', '/en');
  await expect(side.getByRole('link', { name: msg('en', 'common.mainSite'), exact: true })).toHaveAttribute('href', MAIN);
  if (info.project.name === 'mobile') await page.keyboard.press('Escape');
  await openAccountMenu(page);
  await expect(mainSiteItem(page)).toHaveAttribute('href', MAIN);
  await mainSiteItem(page).click();
  await expect(page).toHaveURL(`${MAIN}/`);

  // Pages with the public top bar keep the dashboard link too, and the language stays.
  await page.goto('/ta/terms');
  await page.waitForLoadState('networkidle');
  await expect(logo(page)).toHaveAttribute('href', '/ta');
});

test('E140 staff: the logo goes to the console and "View public site" goes to the website', async ({ page }, info) => {
  const staff = await createUser('e140-staff');
  await addMitraMember(staff.id, 'admin_support');
  await loginUi(page, staff);
  await openAdminWithMfa(page);
  await page.waitForLoadState('networkidle');
  if (info.project.name === 'mobile') await page.getByRole('button', { name: msg('en', 'ws.openMenu'), exact: true }).first().click();
  await expect(logo(page)).toHaveAttribute('href', '/en/admin');
  await expect(page.getByRole('link', { name: msg('en', 'adm.publicSite'), exact: true })).toHaveAttribute('href', MAIN);

  for (const path of ['/en/notifications', '/en/terms']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(logo(page), path).toHaveAttribute('href', '/en/admin');
  }
});

test('E140 redirects: a protected page is remembered through sign-in and an outside address is refused', async ({ page }) => {
  const { owner, orgId } = await createBusinessOwner('e140-next');
  const wanted = `/en/orgs/${orgId}/business/products`;
  await page.goto(wanted);
  await expect(page).toHaveURL(`${BASE_URL}/en/login?next=${encodeURIComponent(wanted)}`);
  await page.locator('#email').fill(owner.email);
  await page.locator('#password').fill(owner.password);
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(`${BASE_URL}${wanted}`);

  for (const bad of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/\t/evil.example']) {
    await page.context().clearCookies();
    await loginUi(page, owner, 'en', bad);
    expect(new URL(page.url()).origin, bad).toBe(new URL(BASE_URL).origin);
    expect(pathOf(page), bad).toBe('/en');
  }
  // The confirmation-link handler refuses them too.
  const r = await page.request.get(`/auth/callback?token_hash=not-a-real-token&type=email&next=${encodeURIComponent('https://evil.example')}`, { maxRedirects: 0 });
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location!, BASE_URL).origin).toBe(new URL(BASE_URL).origin);
});

test('E140 invitation: "Sign up" keeps the invitation as the page to return to', async ({ page }) => {
  const token = 'a'.repeat(64);
  for (const path of [`/ms/invite/${token}`, `/ta/invite/partner/${token}`]) {
    await page.goto(path);
    const l = path.startsWith('/ms') ? 'ms' : 'ta';
    await expect(page.locator('main').getByRole('link', { name: msg(l, 'invite.signUp'), exact: true })).toHaveAttribute('href', `/${l}/signup?next=${encodeURIComponent(path)}`);
  }
});

test('E140 email links: confirmation and password reset open in the account language, without a language cookie', async ({ page, browser }) => {
  const account = { locale: 'ta' as const, name: 'E140 Tamil', email: uniqEmail('e140-ta'), password: strongPassword() };
  await submitSignUp(page, account);
  await expect(page).toHaveURL(/\/ta\/signup\/check-email$/);
  // A mail app opens the link in a browser that has never chosen a language.
  const open = async (match: RegExp, seen: Set<string>) => {
    const mail = await waitForMail(account.email, { match, seen });
    const link = new URL(confirmLink(mail));
    const context = await browser.newContext({ baseURL: BASE_URL, locale: 'en-US' });
    const p = await context.newPage();
    await p.goto(`${link.pathname}${link.search}`);
    return { p, context };
  };
  const seen = new Set<string>();
  const confirmed = await open(/type=email/, seen);
  await expect(confirmed.p).toHaveURL(`${BASE_URL}/ta`);
  await confirmed.context.close();

  await page.goto('/ta/forgot-password');
  await page.locator('#email').fill(account.email);
  await page.locator('main form button[type=submit]').click();
  const reset = await open(/type=recovery/, seen);
  await expect(reset.p).toHaveURL(`${BASE_URL}/ta/reset-password`);
  await reset.context.close();
});

test('E140 "List your business": someone who already has an account can sign in and still arrive at the business form', async ({ page }) => {
  const member = await createUser('e140-seller');
  await page.goto('/ms/list-your-business');
  await expect(page).toHaveURL(`${BASE_URL}/ms/signup?intent=sell`);
  await page.locator('main').getByRole('link', { name: msg('ms', 'nav.signIn'), exact: true }).click();
  await expect(page).toHaveURL(`${BASE_URL}/ms/login?next=${encodeURIComponent('/ms/list-your-business')}`);
  await page.locator('#email').fill(member.email);
  await page.locator('#password').fill(member.password);
  await page.locator('main form button[type=submit]').click();
  await expect(page).toHaveURL(`${BASE_URL}/ms/orgs/new?purpose=sell`);
});

test('E140 sign-in keeps the query of the requested page (chosen product, partner thread)', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000001';
  for (const wanted of [`/en/sourcing/new?product=${id}`, `/ta/sourcing/${id}?partner=${id}`]) {
    await page.goto(wanted);
    const login = new URL(page.url());
    expect(login.pathname).toBe(`/${wanted.split('/')[1]}/login`);
    expect(login.searchParams.get('next')).toBe(wanted);
  }
});

test('a visitor has a Home link in the menu, and contacting a business explains why to sign in', async ({ page }) => {
  await page.goto('/en/directory');
  await openPublicMenu(page);
  await expect(page.locator('.pub-nav').getByRole('link', { name: msg('en', 'nav.home'), exact: true })).toHaveAttribute('href', MAIN);
  for (const path of ['login', 'signup']) {
    await page.goto(`/en/${path}?next=%2Fen%2Fdirectory%2Fsome-business`);
    await expect(page.getByText(msg('en', 'login.whyContact'))).toBeVisible();
  }
  await page.goto('/en/login');
  await expect(page.getByText(msg('en', 'login.whyContact'))).toHaveCount(0);
});
