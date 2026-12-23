import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { crc32 } from '../../src/lib/upload';
import { createOrgAs, createUser, sql, uniq, type TestUser } from './support/db';
import { dl } from './support/deals-ui';
import { BASE_URL, CRON_SECRET } from './support/env';
import { EICAR, scanner } from './support/clamd-stub';
import { expectNoHorizontalScroll, freshContext, loginUi } from './support/ui';

// E152 Messaging attachments (photo, document, camera): upload with progress, retry, remove, send, view, download; and the security rules:
// only the two organisations of the conversation can read a file, nothing is served before it is scanned clean, infected files are refused.
const NO_SCANNER = process.env.E2E_NO_SCANNER === '1';

const be32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (type: string, data: Buffer) => Buffer.concat([be32(data.length), Buffer.from(type), data, be32(crc32(Buffer.concat([Buffer.from(type), data])))]);
/** A real, valid PNG (a flat colour) that is unique per `tag`. */
function png(tag: string, w = 120, h = 90): Buffer {
  const hue = createHash('sha256').update(tag).digest();
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [hue[0]!, hue[1]!, hue[2]!]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.concat([be32(w), be32(h), Buffer.from([8, 2, 0, 0, 0])])), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const pdf = (tag: string) => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${tag} ${uniq('p')}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1');
const photoFile = (name: string) => ({ name, mimeType: 'image/png', buffer: png(name) });
const pdfFile = (name: string, tag = name) => ({ name, mimeType: 'application/pdf', buffer: pdf(tag) });

interface Conv { id: string; buyer: TestUser; seller: TestUser; buyerOrg: string; sellerOrg: string }
async function conversation(): Promise<Conv> {
  const buyer = await createUser('e152b', { name: 'Nurul Huda' });
  const seller = await createUser('e152s', { name: 'Siti Aminah' });
  const buyerOrg = await createOrgAs(buyer, 'buyer', `Huda Events ${uniq('b')}`);
  const sellerOrg = await createOrgAs(seller, 'business', `Rempah Catering ${uniq('s')}`);
  const id = String((await sql<{ id: string }>(
    `insert into public.enquiries(buyer_org_id,seller_org_id,origin,topic,opened_by_org_id,created_by) values($1,$2,'listing',$3,$1,$4) returning id`,
    [buyerOrg, sellerOrg, 'Catering for a launch', buyer.id]))[0]!.id);
  return { id, buyer, seller, buyerOrg, sellerOrg };
}

const open = async (page: Page, id: string, locale = 'en') => { await page.goto(`/${locale}/enquiries/${id}`); await page.waitForLoadState('networkidle'); await expect(page.locator('#reply-body')).toBeVisible(); };
const tiles = (page: Page) => page.getByTestId('comp-file');
const attach = (page: Page, kind: 'photo' | 'document', files: { name: string; mimeType: string; buffer: Buffer }[]) =>
  page.getByTestId(kind === 'photo' ? 'pick-photo' : 'pick-document').setInputFiles(files);
const send = (page: Page) => page.getByRole('button', { name: dl('send'), exact: true });
const rescan = () => fetch(`${BASE_URL}/api/v1/jobs/rescan`, { method: 'POST', headers: { authorization: `Bearer ${CRON_SECRET}` } });
async function sweepUntil(attachmentId: string, status: string): Promise<void> {
  for (let i = 0; i < 12; i++) {
    await rescan();
    const r = await sql<{ scan_status: string }>('select scan_status from public.message_attachments where id = $1', [attachmentId]);
    if (r[0]?.scan_status === status) return;
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error(`attachment ${attachmentId} did not become ${status}`);
}
const rowsOf = (enquiryId: string) => sql<{ id: string; display_name: string; scan_status: string; message_id: string | null; removed_at: string | null; storage_path: string }>(
  'select id, display_name, scan_status, message_id, removed_at, storage_path from public.message_attachments where enquiry_id = $1 order by created_at', [enquiryId]);
async function as(browser: Browser, like: Page, user: TestUser) { const ctx = await freshContext(browser, like); const p = await ctx.newPage(); await loginUi(p, user, 'en'); return { ctx, p }; }

test('E152 a buyer attaches a photo and a document with a message; the seller sees both, opens the photo viewer and downloads the document', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);

  // The attach menu: Photo and Document (Camera only on a touch device).
  await page.getByRole('button', { name: 'Attach a file' }).click();
  await expect(page.getByRole('menuitem', { name: /Photo/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Document/ })).toBeVisible();
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await expect(page.getByRole('menuitem', { name: /Camera/ })).toHaveCount(touch ? 1 : 0);
  if (touch) await expect(page.getByTestId('pick-camera')).toHaveAttribute('capture', 'environment');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await attach(page, 'photo', [photoFile('venue-1.png'), photoFile('venue-2.png')]);
  await attach(page, 'document', [pdfFile('menu-and-prices.pdf')]);
  await expect(tiles(page)).toHaveCount(3);
  await expect(tiles(page).first()).toContainText('venue-1.png');
  await expect(tiles(page).nth(2)).toContainText('menu-and-prices.pdf');
  await expect(tiles(page).nth(2)).toContainText(/\d(\.\d)? ?(kB|KB|byte|B)/i);
  for (let i = 0; i < 3; i++) await expect(tiles(page).nth(i)).toHaveAttribute('data-phase', 'ready');
  // The thumbnail of a picked photo is drawn from the browser's own copy (the page's security policy must allow it).
  await expect.poll(() => tiles(page).first().locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expectNoHorizontalScroll(page);

  await page.locator('#reply-body').fill('Photos of the venue and our menu, please quote for 80 guests.');
  await send(page).click();
  await expect(page.locator('.bub.me', { hasText: 'quote for 80 guests' })).toBeVisible();
  // The files keep the order they were chosen in, however the uploads finished.
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.locator('.bub.me .att-photo')).toHaveCount(2);
  await expect(page.locator('.bub.me [data-testid=att-doc]')).toContainText('menu-and-prices.pdf');
  const rows = await rowsOf(c.id);
  expect(rows).toHaveLength(3);
  expect(rows.every((r) => r.message_id && !r.removed_at)).toBe(true);

  // The other party sees the same files.
  const s = await as(browser, page, c.seller);
  await open(s.p, c.id);
  await expect(s.p.locator('.bub.them .att-photo')).toHaveCount(2);
  await expect(s.p.locator('.bub.them .att-photo img').first()).toHaveAttribute('alt', 'venue-1.png');
  const doc = s.p.locator('.bub.them [data-testid=att-doc]');
  await expect(doc).toContainText('menu-and-prices.pdf');
  await expect(s.p.locator('.bub.them img').first()).toHaveJSProperty('complete', true);
  expect(await s.p.locator('.bub.them img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expectNoHorizontalScroll(s.p);

  // Viewer: opens on the photo, next/previous with the keyboard, Escape closes.
  await s.p.locator('.att-photo').first().click();
  const viewer = s.p.locator('dialog.vw[open]');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('.vw-title strong')).toHaveText('venue-1.png');
  await expect(viewer.locator('.vw-title span')).toContainText('1 of 2');
  await s.p.keyboard.press('ArrowRight');
  await expect(viewer.locator('.vw-title strong')).toHaveText('venue-2.png');
  await s.p.keyboard.press('ArrowRight');
  await expect(viewer.locator('.vw-title strong')).toHaveText('venue-1.png');
  await s.p.keyboard.press('+');
  await expect(viewer.locator('.vw-zoom')).toHaveText('150%');
  await s.p.keyboard.press('0');
  await expect(viewer.locator('.vw-zoom')).toHaveText('100%');
  await s.p.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);

  // Document download: the page link goes through the authorised route, which answers with a short-lived signed address and the file's own name.
  const href = await doc.getAttribute('href');
  expect(href).toMatch(/^\/api\/v1\/message-attachments\/[0-9a-f-]{36}\?dl=1$/);
  const hop = await s.p.request.get(href!, { maxRedirects: 0 });
  expect(hop.status()).toBe(302);
  expect(hop.headers()['cache-control']).toContain('no-store');
  const signed = hop.headers().location!;
  expect(signed).toContain('/storage/v1/object/sign/message-attachments/');
  const file = await s.p.request.get(signed);
  expect(file.status()).toBe(200);
  expect(file.headers()['content-disposition']).toContain('menu-and-prices.pdf');
  expect((await file.body()).toString('latin1')).toContain('%PDF-1.4');
  await s.ctx.close();
});

test('E152 a message can be only files; a file can be removed before sending, and the stored copy goes with it', async ({ page }) => {
  test.setTimeout(180_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);
  await attach(page, 'document', [pdfFile('keep.pdf'), pdfFile('drop-me.pdf')]);
  await expect(tiles(page)).toHaveCount(2);
  for (let i = 0; i < 2; i++) await expect(tiles(page).nth(i)).toHaveAttribute('data-phase', 'ready');
  await tiles(page).nth(1).getByRole('button', { name: /^Remove drop-me\.pdf$/ }).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect.poll(async () => (await rowsOf(c.id)).find((r) => r.display_name === 'drop-me.pdf')?.removed_at ?? null).not.toBeNull();

  // No text at all: allowed when there is a file.
  await expect(page.locator('#reply-body')).not.toHaveAttribute('required', '');
  await send(page).click();
  await expect(page.locator('.bub.me [data-testid=att-doc]')).toContainText('keep.pdf');
  // The conversation list shows that the last message was a file, not an empty line.
  await page.goto('/en/enquiries');
  await expect(page.locator('.chat', { hasText: 'Catering for a launch' }).first()).toContainText('Attachment');
});

test('E152 friendly checks before upload: wrong type, too big, empty, more than 5 files', async ({ page }) => {
  test.setTimeout(180_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);
  await attach(page, 'document', [
    { name: 'setup.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ\x90\x00') },
    { name: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(11 * 1024 * 1024, 0x61) },
    { name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
    { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') },
  ]);
  await expect(tiles(page)).toHaveCount(4);
  await expect(tiles(page).nth(0)).toContainText('This type of file cannot be sent');
  await expect(tiles(page).nth(1)).toContainText('larger than 10 MB');
  await expect(tiles(page).nth(2)).toContainText('This file is empty');
  await expect(tiles(page).nth(3)).toContainText('This type of file cannot be sent');
  // Nothing refused counts against the limit or blocks sending a message.
  await page.locator('#reply-body').fill('hello');
  await expect(send(page)).toBeEnabled();
  expect(await rowsOf(c.id)).toHaveLength(0);
  for (let i = 3; i >= 0; i--) await tiles(page).nth(i).getByRole('button', { name: /^Remove / }).click();
  await expect(tiles(page)).toHaveCount(0);

  await attach(page, 'document', [1, 2, 3, 4, 5, 6].map((n) => pdfFile(`doc-${n}.pdf`)));
  await expect(tiles(page)).toHaveCount(5);
  await expect(page.locator('.comp-notice')).toContainText('up to 5 files');
});

test('E152 a failed upload offers Retry and then goes through', async ({ page }) => {
  test.setTimeout(180_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);
  let failed = 0;
  await page.route('**/api/v1/enquiries/*/attachments', async (route) => {
    if (failed++ === 0) return route.abort('connectionreset');
    return route.continue();
  });
  await attach(page, 'document', [pdfFile('quote-request.pdf')]);
  await expect(tiles(page).first()).toHaveAttribute('data-phase', 'error');
  await expect(tiles(page).first()).toContainText('connection was lost');
  await expect(send(page)).toBeDisabled();
  await tiles(page).first().getByRole('button', { name: /^Retry quote-request\.pdf$/ }).click();
  await expect(tiles(page).first()).toHaveAttribute('data-phase', 'ready');
  await expect(send(page)).toBeEnabled();
  expect(failed).toBe(2);
});

test('E152 drag and drop and a pasted picture are added as files', async ({ page }) => {
  test.setTimeout(180_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);
  const bytes = [...png('dropped')];
  await page.evaluate((b) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(b)], 'dropped.png', { type: 'image/png' }));
    const zone = document.querySelector('.dw-thread')!;
    zone.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(page.getByTestId('comp-drop')).toBeVisible();
  await page.evaluate((b) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(b)], 'dropped.png', { type: 'image/png' }));
    document.querySelector('.dw-thread')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(page.getByTestId('comp-drop')).toHaveCount(0);
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page).first()).toContainText('dropped.png');

  await page.evaluate((b) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(b)], 'image.png', { type: 'image/png' }));
    document.querySelector('#reply-body')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [...png('pasted')]);
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).nth(1)).toContainText(/^pasted-/);
  for (let i = 0; i < 2; i++) await expect(tiles(page).nth(i)).toHaveAttribute('data-phase', 'ready');
});

test('E152 security: only the two organisations can read a file; before it is sent only its uploader can; an infected file is refused', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const c = await conversation();
  const outsider = await createUser('e152o', { name: 'Outside Person' });
  await createOrgAs(outsider, 'buyer', `Other Buyer ${uniq('o')}`);
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);

  // Upload one file but do not send yet.
  await attach(page, 'document', [pdfFile('private-plan.pdf')]);
  await expect(tiles(page).first()).toHaveAttribute('data-phase', 'ready');
  const staged = (await rowsOf(c.id))[0]!;
  const url = `/api/v1/message-attachments/${staged.id}`;
  const seller = await as(browser, page, c.seller);
  const out = await as(browser, page, outsider);
  const anon = await browser.newContext({ baseURL: BASE_URL });

  // Unsent: not even the other party can fetch it.
  expect((await seller.p.request.get(url, { maxRedirects: 0 })).status()).toBe(404);
  await send(page).click();
  await expect(page.locator('.bub.me [data-testid=att-doc]')).toBeVisible();

  const own = await page.request.get(url, { maxRedirects: 0 });
  expect(own.status()).toBe(302);
  expect((await seller.p.request.get(url, { maxRedirects: 0 })).status()).toBe(302);
  // Someone outside the conversation, and someone not signed in, get exactly the same "not found" as a file that does not exist.
  const refused = await out.p.request.get(url, { maxRedirects: 0 });
  expect(refused.status()).toBe(404);
  const none = await anon.request.get(`${BASE_URL}${url}`, { maxRedirects: 0 });
  expect(none.status()).toBe(404);
  expect(await none.text()).toBe(await refused.text());
  expect((await out.p.request.get('/api/v1/message-attachments/00000000-0000-4000-8000-000000000000', { maxRedirects: 0 })).status()).toBe(404);
  // The signed link works without a session (it is the short-lived credential), but nothing in the page or the database holds it.
  const dbDump = JSON.stringify(await sql('select * from public.message_attachments where id = $1', [staged.id]));
  expect(dbDump).not.toContain('token=');
  // Outsiders cannot upload into the conversation, and cannot take a file back.
  const post = await out.p.request.post(`/api/v1/enquiries/${c.id}/attachments`, { multipart: { file: pdfFile('x.pdf') }, headers: { origin: BASE_URL } });
  expect(post.status()).toBe(404);
  expect((await out.p.request.delete(url, { headers: { origin: BASE_URL } })).status()).toBe(404);
  expect((await seller.p.request.delete(url, { headers: { origin: BASE_URL } })).status()).toBe(404); // sent files cannot be withdrawn, even by the sender
  expect((await rowsOf(c.id)).filter((r) => r.removed_at)).toHaveLength(0);

  // Wrong content under an allowed name: the type is read from the file, not trusted from its name.
  const fake = await page.request.post(`/api/v1/enquiries/${c.id}/attachments`, { multipart: { file: { name: 'invoice.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ\x90\x00 not a pdf') } }, headers: { origin: BASE_URL } });
  expect(fake.status()).toBe(415);
  const svg = await page.request.post(`/api/v1/enquiries/${c.id}/attachments`, { multipart: { file: { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>') } }, headers: { origin: BASE_URL } });
  expect(svg.status()).toBe(415);
  // A request from another website is refused.
  const cross = await page.request.post(`/api/v1/enquiries/${c.id}/attachments`, { multipart: { file: pdfFile('y.pdf') }, headers: { origin: 'https://evil.example' } });
  expect([403, 400]).toContain(cross.status());
  const before = (await rowsOf(c.id)).length;

  if (!NO_SCANNER) {
    const virus = await page.request.post(`/api/v1/enquiries/${c.id}/attachments`, { multipart: { file: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from(EICAR, 'latin1') } }, headers: { origin: BASE_URL } });
    expect(virus.status()).toBeGreaterThanOrEqual(400);
    expect((await virus.json()).errorKey).toBe('file_infected');
  }
  expect((await rowsOf(c.id)).length).toBe(before);
  await Promise.all([seller.ctx.close(), out.ctx.close(), anon.close()]);
});

test('E152 a file is never served before it is scanned clean: it shows Scanning, then becomes available after the sweep', async ({ page, browser }) => {
  test.skip(NO_SCANNER, 'needs the stub scanner');
  test.setTimeout(240_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'en');
  await open(page, c.id);
  await scanner.down();
  try {
    await attach(page, 'document', [pdfFile('contract-draft.pdf')]);
    await expect(tiles(page).first()).toHaveAttribute('data-phase', 'ready');
    await expect(tiles(page).first()).toContainText('virus check finishes after you send');
    await send(page).click();
    const row = page.locator('.bub.me [data-testid=att-doc]');
    await expect(row).toHaveAttribute('data-status', 'scanning');
    await expect(row).toContainText('Being checked for viruses');
    await expect(row.locator('a')).toHaveCount(0);
    const id = (await rowsOf(c.id))[0]!.id;
    // Nobody can fetch it while it is unscanned, not the sender and not the other party.
    expect((await page.request.get(`/api/v1/message-attachments/${id}?dl=1`, { maxRedirects: 0 })).status()).toBe(404);
    const seller = await as(browser, page, c.seller);
    expect((await seller.p.request.get(`/api/v1/message-attachments/${id}?dl=1`, { maxRedirects: 0 })).status()).toBe(404);

    await scanner.up();
    await sweepUntil(id, 'clean');
    await page.reload();
    await expect(page.locator('.bub.me a[data-testid=att-doc]')).toHaveAttribute('data-status', 'clean');
    expect((await page.request.get(`/api/v1/message-attachments/${id}?dl=1`, { maxRedirects: 0 })).status()).toBe(302);
    await seller.ctx.close();
  } finally {
    await scanner.up();
  }
});

test('E152 Bahasa Melayu: the attach menu, tiles and thread files are fully in Malay; phone layout does not scroll sideways', async ({ page }) => {
  test.setTimeout(180_000);
  const c = await conversation();
  await loginUi(page, c.buyer, 'ms');
  await open(page, c.id, 'ms');
  await page.getByRole('button', { name: 'Lampirkan fail' }).click();
  await expect(page.getByRole('menuitem', { name: /Foto/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Dokumen/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await attach(page, 'document', [{ name: 'setup.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') }]);
  await expect(tiles(page).first()).toContainText('Jenis fail ini tidak boleh dihantar');
  await expectNoHorizontalScroll(page);
});
