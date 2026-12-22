import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createBusinessOwner } from './support/biz';
import { msg } from './support/i18n';
import { loginUi } from './support/ui';
import type { Page } from '@playwright/test';

// The workspace shell has a pre-existing 15px document overflow at 768px (also on /account); this page's own content must not overflow.
async function expectMainFits(page: Page) {
  const bad = await page.evaluate(() => { const cw = document.documentElement.clientWidth; return [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > cw + 1 && !e.closest('.dtable-wrap') && !e.classList.contains('sr')).map((e) => e.tagName + '.' + e.className); });
  expect(bad).toEqual([]);
}

// Membership & Billing is front-end only: the production path shows an honest empty state; synthetic previews exist only outside production builds.
const L = 'en';
const OUT = process.env.BILLING_SHOTS_DIR;
const WIDTHS = [1440, 768, 390];
const STATES = ['beta', 'paid', 'cancelling', 'pastdue'] as const;

test('Membership & Billing: empty state, preview states, stub actions, no overflow', async ({ page }) => {
  test.setTimeout(240_000);
  const { owner } = await createBusinessOwner('r-bil');
  await loginUi(page, owner, L);

  await page.goto(`/${L}/settings/membership`);
  await expect(page.getByRole('heading', { name: msg(L, 'membershipBilling.emptyTitle') })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/INV-|4242/);

  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`/${L}/settings/membership`);
    await expect(page.locator('main h1')).toBeVisible();
    await expectMainFits(page);
    if (OUT) await page.screenshot({ path: path.join(OUT, `empty-${w}.png`), fullPage: true });
  }

  // Synthetic previews exist only on a dev server (never in a production build), so CI's production build skips this part.
  test.skip(!OUT, 'preview states need BILLING_SHOTS_DIR on a dev server');
  for (const s of STATES) {
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(`/${L}/settings/membership?preview=${s}${s === 'paid' ? '&notice=success' : s === 'pastdue' ? '&notice=failed' : ''}`);
      await expect(page.locator('main .mb-hero')).toBeVisible();
      await expectMainFits(page);
      if (s === 'beta') {
        await expect(page.locator('main')).toContainText(/RM\s?0/);
        await expect(page.locator('main')).toContainText('RM99');
      }
      if (OUT) await page.screenshot({ path: path.join(OUT, `${s}-${w}.png`), fullPage: true });
    }
  }

  // cancel needs confirmation; the stub does nothing else
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/${L}/settings/membership?preview=paid`);
  await page.getByRole('button', { name: msg(L, 'membershipBilling.cancel') }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  if (OUT) await page.screenshot({ path: path.join(OUT, 'cancel-dialog-1440.png') });
  await dlg.getByRole('button', { name: msg(L, 'membershipBilling.cancelKeep') }).first().click();
  await expect(dlg).toBeHidden();
});
