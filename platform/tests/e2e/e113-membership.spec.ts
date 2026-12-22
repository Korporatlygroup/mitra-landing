import { expect, test } from '@playwright/test';
import { createUser } from './support/db';
import { msg } from './support/i18n';
import { expectNoHorizontalScroll, loginUi } from './support/ui';

// E113: public membership page and the plan buttons (UI only; no billing).
test('E113 pricing page is public, shows both plans and the nav item in Bahasa Melayu', async ({ page }, info) => {
  await page.goto('/ms/membership');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(msg('ms', 'membership.heading1'));
  await expect(page.getByTestId('plan-founding')).toContainText('RM0');
  await expect(page.getByTestId('plan-founding')).toContainText('RM99');
  await expect(page.getByTestId('plan-standard')).toContainText('RM399');
  if (info.project.name === 'desktop') await expect(page.getByRole('link', { name: 'Harga & Keahlian' }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test('E113 FAQ accordion opens with aria-expanded', async ({ page }) => {
  await page.goto('/en/membership');
  const first = page.locator('button.faq-trigger').first();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await first.click();
  await expect(first).toHaveAttribute('aria-expanded', 'true');
});

test('E113 founding button keeps the plan through sign-in and lands on membership settings', async ({ page }) => {
  const u = await createUser('e113');
  await page.goto('/en/membership');
  await page.getByTestId('plan-cta-founding').click();
  await expect(page).toHaveURL(/\/en\/signup\?next=/);
  await loginUi(page, u, 'en', '/en/settings/membership?plan=founding');
  await expect(page).toHaveURL(/\/en\/settings\/membership\?plan=founding/);
  await expect(page.getByTestId('plan-chosen')).toContainText(msg('en', 'membership.founding.name'));
});

test('E113 an unknown plan is ignored and signed-out visitors are sent to sign-in', async ({ page }) => {
  await page.goto('/en/settings/membership?plan=%2F%2Fevil.com');
  await expect(page).toHaveURL(/\/en\/login\?next=%2Fen%2Fsettings%2Fmembership$/);
});
