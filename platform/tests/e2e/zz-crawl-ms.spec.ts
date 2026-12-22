import { writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { createUser } from './support/db';
import { createOrgUi, loginUi } from './support/ui';

const STOP = new Set(['the', 'and', 'your', 'for', 'to', 'of', 'with', 'is', 'are', 'you', 'this', 'that', 'will', 'can', 'or', 'on', 'in', 'a', 'an', 'by', 'from', 'it', 'be', 'not', 'if', 'as', 'at', 'has', 'have']);
const MS = new Set(['dan', 'yang', 'untuk', 'anda', 'dengan', 'di', 'ke', 'ini', 'itu', 'atau', 'dalam', 'tidak', 'akan', 'pada', 'dari', 'kepada', 'oleh', 'adalah', 'boleh']);
const pub = ['/ms', '/ms/directory', '/ms/news', '/ms/membership', '/ms/opportunities', '/ms/business-help', '/ms/help', '/ms/login', '/ms/signup', '/ms/list-your-business', '/ms/express-interest', '/ms/terms', '/ms/privacy', '/ms/cookies', '/ms/complaints', '/ms/government-disclaimer', '/ms/marketplace-policy', '/ms/catalogue', '/ms/forgot-password', '/ms/no-such-page', '/ms/requests/new'];
const signed = ['/ms', '/ms/account', '/ms/orgs', '/ms/notifications', '/ms/requests', '/ms/enquiries', '/ms/business-help/find', '/ms/business-help/saved', '/ms/business-help/settings', '/ms/news', '/ms/help'];

async function scan(page: import('@playwright/test').Page, path: string, out: string[]) {
  await page.goto(path, { waitUntil: 'networkidle' }).catch(() => undefined);
  const data = await page.evaluate(() => ({
    title: document.title,
    lines: document.body.innerText.split('\n').map((l) => l.trim()).filter(Boolean),
    attrs: [...document.querySelectorAll('[aria-label],[placeholder],[title],img[alt]')].map((e) => e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('title') || e.getAttribute('alt') || ''),
  }));
  const all = [`TITLE: ${data.title}`, ...data.lines, ...data.attrs.map((a) => `ATTR: ${a}`)];
  for (const l of all) {
    const words = l.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length < 3) continue;
    const en = words.filter((w) => STOP.has(w)).length;
    const ms = words.filter((w) => MS.has(w)).length;
    if (en >= 2 && en > ms) out.push(`${path} | ${l.slice(0, 160)}`);
  }
}

test('crawl ms', async ({ page }) => {
  test.setTimeout(600_000);
  const out: string[] = [];
  for (const p of pub) await scan(page, p, out);
  const u = await createUser('crawlms', { language: 'ms', name: 'Crawl MS' });
  await loginUi(page, u, 'ms');
  await createOrgUi(page, 'business', 'Crawl Kedai', 'ms');
  for (const p of signed) await scan(page, p, out);
  writeFileSync('C:/Projects/MITRA/gaps/crawl-ms.txt', [...new Set(out)].join('\n'));
});
