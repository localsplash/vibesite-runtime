// CTA plugin tests: serves src/ as /vibesite-runtime/v1/ next to a fixture page, fakes /v1/lead, and drives Chromium.
// Usage: node tests/cta.test.mjs            (needs the playwright package; set PW_CHROMIUM to a Chromium binary if required)
import http from 'http';
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, '..', 'src');
const fixture = fs.readFileSync(path.join(root, 'fixtures', 'cta.html'), 'utf8');
let config = {}, opener = '', leads = [];
const types = { js: 'application/javascript', css: 'text/css', json: 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/v1/lead') {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      leads.push(Object.fromEntries(new URLSearchParams(body)));
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, message: 'We got it.' }));
    });
    return;
  }
  const m = url.pathname.match(/^\/vibesite-runtime\/v1\/([\w.-]+)$/);
  if (m && fs.existsSync(path.join(src, m[1]))) {
    res.writeHead(200, { 'content-type': types[m[1].split('.').pop()] }); res.end(fs.readFileSync(path.join(src, m[1]))); return;
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(fixture.replace('__CONFIG__', JSON.stringify(config).replace(/</g, '\\u003c')).replace('__OPENER__', opener));
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const desktop = { viewport: { width: 1280, height: 800 } };
const mobile = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true };
const shots = process.env.CTA_SHOTS;
let failures = 0;

async function page(cfg, ctxOpts = desktop, query = '', ctx) {
  config = { business: { name: 'Acme Towing', telephone: '+15555550100' }, brand: { accent: '#e4572e' }, ...cfg };
  ctx = ctx || await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(base + '/page' + query);
  await p.waitForFunction(() => window.vibesite && window.vibesite.cta);
  return p;
}
async function test(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failures++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const visible = (p, sel) => p.locator(sel).isVisible();
const dl = p => p.evaluate(() => (window.dataLayer || []).map(d => d.event));

await test('no CTAs: plugin is not loaded', async () => {
  config = {}; const ctx = await browser.newContext(desktop); const p = await ctx.newPage();
  await p.goto(base + '/page'); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => !!document.querySelector('script[src*="cta.js"]')), false);
  await ctx.close();
});

await test('popup: shows after delay, modal, Escape closes and remembers the dismissal', async () => {
  const c = { id: 'quote', format: 'popup', headline: 'Free quote today', text: 'We call back fast.', goal: 'call', trigger: { delay_s: 0.3 } };
  const p = await page({ ctas: [c] });
  assert.equal(await visible(p, 'dialog.vs-cta'), false);
  await p.waitForSelector('dialog.vs-cta[open]');
  if (shots) await p.screenshot({ path: `${shots}/popup-desktop.png` });
  assert.equal(await p.getAttribute('dialog.vs-cta .vs-cta__button', 'href'), 'tel:+15555550100');
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains('vs-cta__button')), true);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.vs-cta__headline')).color), 'rgb(17, 24, 39)');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  assert.equal(await p.locator('dialog.vs-cta').count(), 0);
  assert.deepEqual((await dl(p)).filter(e => e.startsWith('cta_')), ['cta_view', 'cta_dismiss']);
  await p.reload(); await p.waitForTimeout(700);
  assert.equal(await p.locator('dialog.vs-cta').count(), 0, 'dismissed popup must stay hidden');
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test('popup on mobile becomes a bottom bar that lifts floating buttons', async () => {
  const p = await page({ ctas: [{ id: 'call', format: 'popup', headline: 'Need a tow?', eyebrow: 'Open 24/7', goal: 'call', trigger: { delay_s: 0 } }] }, mobile);
  await p.waitForSelector('.vs-cta--bottom_bar');
  assert.equal(await p.locator('dialog.vs-cta').count(), 0);
  await p.waitForTimeout(400);
  const [bar, flt] = await Promise.all([p.locator('.vs-cta--bottom_bar').boundingBox(), p.locator('#float').boundingBox()]);
  assert.ok(flt.y + flt.height <= bar.y + 1, `floating button (${flt.y + flt.height}) must sit above the bar (${bar.y})`);
  if (shots) await p.screenshot({ path: `${shots}/bar-mobile.png` });
  await p.click('.vs-cta--bottom_bar .vs-cta__close');
  assert.equal(await p.locator('.vs-cta--bottom_bar').count(), 0);
  const back = await p.locator('#float').boundingBox();
  assert.ok(Math.abs(back.y - (800 - 16 - 56)) < 2, 'floating button returns');
  await p.context().close();
});

await test('pages include/exclude and devices', async () => {
  const p = await page({ ctas: [
    { id: 'a', format: 'top_bar', headline: 'A', goal: 'link', button: { url: '/x' }, pages: { include: ['/contact'] } },
    { id: 'b', format: 'top_bar', headline: 'B', goal: 'link', button: { url: '/x' }, pages: { exclude: ['/page'] } },
    { id: 'c', format: 'top_bar', headline: 'C', goal: 'link', button: { url: '/x' }, devices: ['mobile'] },
    { id: 'd', format: 'top_bar', headline: 'D', goal: 'link', button: { url: '/x' }, pages: { include: ['/pa*'] } }] });
  await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => window.vibesite.cta.shown), ['d']);
  await p.context().close();
});

await test('lead_capture: form validates, posts to /v1/lead, thanks, then suppresses', async () => {
  leads = [];
  const c = { id: 'lead', format: 'popup', headline: 'Free estimate', goal: 'lead_capture', trigger: { delay_s: 0 } };
  const p = await page({ ctas: [c] });
  await p.waitForSelector('dialog.vs-cta[open]');
  await p.click('dialog.vs-cta .vs-cta__button');
  await p.waitForSelector('.vs-cta__form');
  await p.click('.vs-cta__submit');
  assert.equal(await visible(p, '.vs-cta__error'), true);
  assert.equal(leads.length, 0);
  await p.fill('input[name=name]', 'Pat Doe'); await p.fill('input[name=phone]', '(555) 555-0199');
  if (shots) await p.screenshot({ path: `${shots}/form-desktop.png` });
  await p.click('.vs-cta__submit');
  await p.waitForSelector('.vs-cta__success');
  assert.equal(leads.length, 1);
  assert.equal(leads[0].name, 'Pat Doe'); assert.equal(leads[0].phone, '(555) 555-0199'); assert.equal(leads[0].website, '');
  assert.match(leads[0].source, /Free estimate/);
  assert.ok((await dl(p)).includes('cta_submit'));
  assert.ok(await p.evaluate(() => +localStorage.getItem('vs_lead_at') > 0));
  await p.reload(); await p.waitForTimeout(500);
  assert.equal(await p.locator('dialog.vs-cta').count(), 0, 'suppressed after a lead');
  await p.context().close();
});

await test('call_clicked suppression and session cap', async () => {
  const cfg = { ctas: [{ id: 'q', format: 'popup', headline: 'Q', goal: 'call', trigger: { delay_s: 0.2 }, suppress_when: ['call_clicked'], frequency: { dismiss_days: 0 } }] };
  const p = await page(cfg);
  await p.waitForSelector('dialog.vs-cta[open]');
  await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  await p.reload(); await p.waitForTimeout(600);
  assert.equal(await p.locator('dialog.vs-cta').count(), 0, 'max_per_session 1 for modals');
  await p.evaluate(() => sessionStorage.clear());
  await p.evaluate(() => document.getElementById('tel').addEventListener('click', e => e.preventDefault()));
  await p.click('#tel');
  await p.reload(); await p.waitForTimeout(600);
  assert.equal(await p.locator('dialog.vs-cta').count(), 0, 'suppressed after a phone tap');
  await p.context().close();
});

await test('minimize_to edge_tab reopens the popup, also on the next page', async () => {
  const cfg = { ctas: [{ id: 'm', format: 'popup', headline: 'Spring offer', goal: 'link', button: { url: '/offer', label: 'See offer' }, trigger: { delay_s: 0 }, minimize_to: 'edge_tab', minimized_label: 'Spring offer' }] };
  const p = await page(cfg);
  await p.waitForSelector('dialog.vs-cta[open]');
  await p.click('dialog.vs-cta .vs-cta__close'); await p.waitForTimeout(300);
  assert.equal(await visible(p, '.vs-cta--edge_tab'), true);
  if (shots) await p.screenshot({ path: `${shots}/edge-tab.png` });
  await p.reload(); await p.waitForSelector('.vs-cta--edge_tab');
  await p.click('.vs-cta--edge_tab');
  await p.waitForSelector('dialog.vs-cta[open]');
  assert.equal(await p.locator('.vs-cta--edge_tab').count(), 0);
  await p.context().close();
});

await test('one modal at a time; the second waits', async () => {
  const p = await page({ ctas: [
    { id: 'one', format: 'popup', headline: 'One', goal: 'call', trigger: { delay_s: 0 } },
    { id: 'two', format: 'fullscreen', headline: 'Two', goal: 'call', trigger: { delay_s: 0.2 } }] });
  await p.waitForSelector('dialog.vs-cta[open]'); await p.waitForTimeout(400);
  assert.equal(await p.locator('dialog.vs-cta').count(), 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(800);
  assert.equal(await p.locator('dialog.vs-cta--fullscreen[open]').count(), 1);
  if (shots) await p.screenshot({ path: `${shots}/fullscreen.png` });
  await p.context().close();
});

await test('?vs_cta forces a CTA; ?vs_cta=off hides all; click opener; schedule', async () => {
  const ctas = [{ id: 'f', format: 'popup', headline: 'Forced', goal: 'call', trigger: { delay_s: 60 }, pages: { include: ['/nowhere'] } },
    { id: 'old', format: 'top_bar', headline: 'Old', goal: 'call', schedule: { end: '2001-01-01' } }];
  let p = await page({ ctas }, desktop, '?vs_cta=f');
  await p.waitForSelector('dialog.vs-cta[open]', { timeout: 2000 });
  await p.context().close();
  p = await page({ ctas: [{ id: 'bar', format: 'top_bar', headline: 'Bar', goal: 'call' }] }, desktop, '?vs_cta=off');
  await p.waitForTimeout(300); assert.equal(await p.locator('.vs-cta').count(), 0);
  await p.context().close();
  opener = 'clk';
  p = await page({ ctas: [{ id: 'clk', format: 'popup', headline: 'On click', goal: 'call', trigger: { click: true } }, ctas[1]] });
  await p.waitForTimeout(500); assert.equal(await p.locator('.vs-cta').count(), 0, 'click-only and past schedule stay hidden');
  await p.click('#opener'); await p.waitForSelector('dialog.vs-cta[open]');
  await p.context().close();
  opener = '';
});

await test('custom <template> replaces the markup; theme tokens apply', async () => {
  config = {};
  const ctx = await browser.newContext(desktop); const p = await ctx.newPage();
  await p.route('**/page', async r => {
    const c = { business: {}, ctas: [{ id: 't', format: 'popup', headline: 'Templated', goal: 'link', button: { url: '/go', label: 'Go' }, trigger: { delay_s: 0 }, theme: { accent: '#0a7', radius: 4 } }] };
    r.fulfill({ contentType: 'text/html', body: fixture.replace('__CONFIG__', JSON.stringify(c)).replace('<main>', '<template id="vs-cta-t"><div class="mine"><h3 data-vs-slot="headline"></h3><span data-vs-slot="button"></span></div></template><main>') });
  });
  await p.goto(base + '/page'); await p.waitForSelector('dialog.vs-cta[open] .mine');
  assert.equal(await p.textContent('.mine h3'), 'Templated');
  assert.equal(await p.getAttribute('.mine a.vs-cta__button', 'href'), '/go');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.vs-cta__button')).backgroundColor), 'rgb(0, 170, 119)');
  await ctx.close();
});

await browser.close(); server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
