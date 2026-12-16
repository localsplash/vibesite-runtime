// Gallery lightbox tests: serves src/ as /vibesite-runtime/v1/ next to a fixture page shaped like Dudaport's
// .dmPhotoGallery output, and drives Chromium.
// Usage: node tests/gallery.test.mjs       (needs the playwright package; set PW_CHROMIUM to a Chromium binary if required)
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import assert from 'assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, '..', 'src');
const fixture = fs.readFileSync(path.join(root, 'fixtures', 'gallery.html'), 'utf8');
// The standard contract (docs/gallery.md): <figure>s with <figcaption>s inside [data-vs-gallery].
const standard = fs.readFileSync(path.join(root, 'fixtures', 'gallery-standard.html'), 'utf8');
// A solid 40x30 PNG for every /assets/img/ path.
function png(w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([40, 120, 200], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const image = png(40, 30);
const types = { js: 'application/javascript', css: 'text/css', json: 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/vibesite-runtime\/v1\/([\w.-]+)$/);
  if (m && fs.existsSync(path.join(src, m[1]))) {
    res.writeHead(200, { 'content-type': types[m[1].split('.').pop()] }); res.end(fs.readFileSync(path.join(src, m[1]))); return;
  }
  if (url.pathname.startsWith('/assets/img/')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(image); return; }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(url.pathname === '/standard' ? standard : fixture);
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const desktop = { viewport: { width: 1280, height: 800 } };
const mobile = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true };
const shots = process.env.GALLERY_SHOTS;
let failures = 0;

async function page(opts = desktop, at = '/gallery') {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.route('https://irp.cdn-website.com/**', r => r.abort());
  await p.goto(base + at);
  await p.waitForFunction(() => window.vibesiteRuntime && document.querySelector('.vs-lightbox-trigger'));
  return p;
}
async function test(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failures++; console.log('FAIL', name, '\n     ', process.env.VERBOSE ? e.message : e.message.split('\n')[0]); }
}
const lbSrc = p => p.evaluate(() => new URL(document.querySelector('.vs-lightbox__img').src).pathname);
const lbOpen = p => p.evaluate(() => { const b = document.querySelector('.vs-lightbox'); return !!b && !b.hidden; });

await test('clicking an unlinked tile opens it full screen with its caption', async () => {
  const p = await page();
  await p.click('#t0');
  assert.equal(await lbOpen(p), true);
  assert.equal(await lbSrc(p), '/assets/img/one-full.png');
  const box = await p.locator('.vs-lightbox').boundingBox();
  assert.deepEqual([box.width, box.height], [1280, 800], 'covers the viewport');
  assert.equal(await p.textContent('.vs-lightbox__caption strong'), 'Big move');
  assert.equal(await p.textContent('.vs-lightbox__caption span'), 'Three rooms in a day');
  assert.equal(await p.getAttribute('.vs-lightbox__img', 'alt'), 'Truck loaded');
  assert.equal(await p.textContent('.vs-lightbox__count'), '1 / 2', 'hidden-row tiles are not in the set until shown');
  assert.equal(await p.evaluate(() => document.activeElement.className), 'vs-lightbox__close');
  assert.equal(await p.evaluate(() => (window.dataLayer || []).some(d => d.event === 'gallery_open')), true);
  if (shots) await p.screenshot({ path: `${shots}/lightbox-desktop.png` });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test('arrows and keys move between images; a Duda CDN URL falls back to the tile image', async () => {
  const p = await page();
  await p.click('#t0');
  await p.keyboard.press('ArrowRight');
  assert.equal(await lbSrc(p), '/assets/img/two.png');
  assert.equal(await p.locator('.vs-lightbox__caption').isHidden(), true);
  await p.click('.vs-lightbox__next');
  assert.equal(await lbSrc(p), '/assets/img/one-full.png', 'wraps around');
  await p.click('.vs-lightbox__prev');
  assert.equal(await lbSrc(p), '/assets/img/two.png');
  await p.keyboard.press('Escape');
  assert.equal(await lbOpen(p), false);
  assert.equal(await p.evaluate(() => document.activeElement.id), 't0', 'focus returns to the tile that opened it');
  await p.context().close();
});

await test('View more adds the revealed tiles; backdrop click closes', async () => {
  const p = await page();
  await p.click('.photoGalleryViewAll');
  await p.click('#t2');
  assert.equal(await p.textContent('.vs-lightbox__count'), '3 / 3');
  await p.mouse.click(5, 400);
  assert.equal(await lbOpen(p), false);
  await p.context().close();
});

await test('clicking the caption laid over a tile opens it; a link in the caption still navigates', async () => {
  const p = await page();
  await p.click('.caption-title', { timeout: 3000 });
  assert.equal(await lbOpen(p), true, 'opened');
  assert.equal(await lbSrc(p), '/assets/img/one-full.png');
  await p.keyboard.press('Escape');
  assert.equal(await lbOpen(p), false, 'closed');
  await p.click('#caplink', { timeout: 3000 });
  await p.waitForURL('**/more');
  await p.context().close();
});

await test('linked tiles keep navigating and get no zoom cursor', async () => {
  const p = await page();
  assert.equal(await p.evaluate(() => document.getElementById('linked').classList.contains('vs-lightbox-trigger')), false);
  await p.click('#linked');
  await p.waitForURL('**/moving-services');
  assert.equal(await lbOpen(p), false);
  await p.context().close();
});

await test('keyboard: tiles are focusable and Enter opens them', async () => {
  const p = await page();
  assert.equal(await p.getAttribute('#t0', 'tabindex'), '0');
  assert.equal(await p.getAttribute('#t0', 'aria-label'), 'View larger image: Big move');
  await p.focus('#t1');
  await p.keyboard.press('Enter');
  assert.equal(await lbSrc(p), '/assets/img/two.png');
  await p.context().close();
});

await test('mobile: tap opens, swipe moves, page does not scroll behind', async () => {
  const p = await page(mobile);
  await p.tap('#t0');
  assert.equal(await lbOpen(p), true);
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden');
  await p.evaluate(() => {
    const b = document.querySelector('.vs-lightbox');
    const t = (type, x) => b.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: b, clientX: x, clientY: 400 })],
      changedTouches: [new Touch({ identifier: 1, target: b, clientX: x, clientY: 400 })] }));
    t('touchstart', 300); t('touchend', 100);
  });
  assert.equal(await lbSrc(p), '/assets/img/two.png');
  if (shots) await p.screenshot({ path: `${shots}/lightbox-mobile.png` });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

// ------------------------------------------------------------ standard contract
const std = (opts = desktop) => page(opts, '/standard');

await test('standard: a figure opens its largest srcset image with its figcaption as the description', async () => {
  const p = await std();
  await p.click('#s0 img');
  assert.equal(await lbOpen(p), true);
  assert.equal(await lbSrc(p), '/assets/img/a-1600.png');
  assert.equal(await p.textContent('.vs-lightbox__caption span'), 'New 200 amp panel with labelled breakers. Electrical services');
  assert.equal(await p.locator('.vs-lightbox__caption strong').count(), 0);
  assert.equal(await p.getAttribute('.vs-lightbox__img', 'alt'), 'Panel upgrade in a garage');
  assert.equal(await p.textContent('.vs-lightbox__count'), '1 / 3', 'the skipped item is left out');
  if (shots) await p.screenshot({ path: `${shots}/standard-desktop.png` });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test('standard: data-full, caption title/text, and an image link opens instead of navigating', async () => {
  const p = await std();
  await p.click('#s1 figcaption');
  assert.equal(await lbSrc(p), '/assets/img/b-full.png');
  assert.equal(await p.textContent('.vs-lightbox__caption strong'), 'Kitchen remodel');
  assert.equal(await p.textContent('.vs-lightbox__caption span'), 'Island, pendants and under-cabinet lights.');
  await p.keyboard.press('Escape');
  await p.click('#s2link');
  assert.equal(await lbOpen(p), true);
  assert.equal(await lbSrc(p), '/assets/img/c-large.png');
  assert.equal(await p.locator('.vs-lightbox__caption').isHidden(), true, 'no figcaption, no caption');
  assert.equal(new URL(p.url()).pathname, '/standard');
  await p.context().close();
});

await test('standard: a page link in a figcaption still navigates; skipped items stay plain', async () => {
  const p = await std();
  assert.equal(await p.evaluate(() => document.getElementById('skipped').classList.contains('vs-lightbox-trigger')), false);
  await p.click('#caplink');
  await p.waitForURL('**/electrical');
  await p.context().close();
});

await test('standard: figures are focusable, labelled, and Enter opens them', async () => {
  const p = await std();
  assert.equal(await p.getAttribute('#s0', 'tabindex'), '0');
  assert.equal(await p.getAttribute('#s0', 'aria-label'), 'View larger image: Panel upgrade in a garage');
  assert.equal(await p.getAttribute('#s1', 'aria-label'), 'View larger image: Kitchen remodel');
  await p.focus('#s1');
  await p.keyboard.press('Enter');
  assert.equal(await lbSrc(p), '/assets/img/b-full.png');
  await p.keyboard.press('ArrowRight');
  assert.equal(await lbSrc(p), '/assets/img/c-large.png');
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement.id), 's1', 'focus returns to the figure that opened it');
  await p.context().close();
});

await test('standard: mobile tap opens and swipe moves', async () => {
  const p = await std(mobile);
  await p.tap('#s0 img');
  assert.equal(await lbOpen(p), true);
  await p.evaluate(() => {
    const b = document.querySelector('.vs-lightbox');
    const t = (type, x) => b.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: b, clientX: x, clientY: 400 })],
      changedTouches: [new Touch({ identifier: 1, target: b, clientX: x, clientY: 400 })] }));
    t('touchstart', 300); t('touchend', 100);
  });
  assert.equal(await lbSrc(p), '/assets/img/b-full.png');
  if (shots) await p.screenshot({ path: `${shots}/standard-mobile.png` });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await browser.close(); server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
