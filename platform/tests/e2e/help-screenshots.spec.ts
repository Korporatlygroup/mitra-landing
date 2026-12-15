import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import sharp from 'sharp';
import { createOrgAs, createUser, sql } from './support/db';
import { loginUi } from './support/ui';
import { platformDir } from './support/env';

// Regenerates public/help/*.webp and manifest.json from the running local app with synthetic data. Run: HELP_SHOTS=1 npx playwright test help-screenshots
test.skip(!process.env.HELP_SHOTS, 'set HELP_SHOTS=1 to regenerate the help screenshots');
test.describe.configure({ mode: 'serial' });

interface Shot { id: string; route: string; marks: string[]; before?: (page: import('@playwright/test').Page) => Promise<void> }
const SHOTS: Shot[] = [
  { id: 'home-checklist', route: '/en', marks: ['[data-checklist]'] },
  { id: 'business-details', route: '/en/orgs/{org}/business/360', marks: ['main h1'] },
  { id: 'verification', route: '/en/orgs/{org}/business/verification', marks: ['main h1', 'main input[type=file]'] },
  { id: 'directory', route: '/en/directory', marks: ['main input[type=search], main input[name=q]', 'main select'] },
  { id: 'requests', route: '/en/requests', marks: ['main h1'] },
  { id: 'messages', route: '/en/enquiries', marks: ['main h1'] },
  { id: 'members', route: '/en/orgs/{org}/members', marks: ['main h1'] },
  { id: 'account', route: '/en/account', marks: ['main h1'] },
  { id: 'help-search', route: '/en/help', marks: ['#help-q'], before: async (p) => { await p.locator('#help-q').fill('upload'); } },
];

test('help screenshots', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const owner = await createUser('helpshot', { name: 'Sample Owner' });
  const org = await createOrgAs(owner, 'business', 'Sample Kedai');
  await sql(`insert into public.guide_progress (user_id, guide_key, version, status) select id, 'welcome', 1, 'dismissed' from auth.users where email = $1`, [owner.email]);
  const out = path.join(platformDir, 'public', 'help');
  fs.mkdirSync(out, { recursive: true });
  const manifest: Record<string, Record<string, { x: number; y: number }[]>> = {};
  for (const width of [1280, 360]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 1280 ? 800 : 740 } });
    const p = await ctx.newPage();
    await loginUi(p, owner);
    for (const s of SHOTS) {
      await p.goto(s.route.replace('{org}', org));
      await p.waitForLoadState('networkidle');
      await s.before?.(p);
      await p.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
      const png = await p.screenshot({ fullPage: false });
      const h = (await sharp(png).metadata()).height ?? 800;
      const marks: { x: number; y: number }[] = [];
      for (const sel of s.marks) {
        const b = await p.locator(sel).first().boundingBox().catch(() => null);
        if (b) marks.push({ x: Math.round(((b.x + 12) / width) * 1000) / 10, y: Math.round(((b.y + 12) / h) * 1000) / 10 });
      }
      (manifest[s.id] ??= {})[String(width)] = marks;
      await sharp(png).webp({ quality: 70 }).toFile(path.join(out, `${s.id}-${width}.webp`));
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
});
