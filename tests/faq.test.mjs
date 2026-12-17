// FAQ plugin tests: serves src/ as /vibesite-runtime/v1/ next to fixture pages and drives Chromium.
// Usage: node tests/faq.test.mjs
import http from 'http';
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pw = ['playwright', '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright'].map(m => { try { return require(m); } catch { return null; } }).find(Boolean);
const { chromium } = pw;

const root = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(root, '..', 'src');
const fixture = fs.readFileSync(path.join(root, 'fixtures', 'faq.html'), 'utf8');
const ACCORDION = '<div data-element-type="ssraccordion"><ul><li>Old question kept?</li></ul></div>';
let config = {}, body = '', ld = '';
const types = { js: 'application/javascript', css: 'text/css', json: 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/vibesite-runtime\/v1\/([\w.-]+)$/);
  if (m && fs.existsSync(path.join(src, m[1]))) {
    res.writeHead(200, { 'content-type': types[m[1].split('.').pop()] }); res.end(fs.readFileSync(path.join(src, m[1]))); return;
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(fixture.replace('__CONFIG__', JSON.stringify(config).replace(/</g, '\\u003c')).replace('__BODY__', body).replace('__LD__', ld));
});
await new Promise(r => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const exe = process.env.PW_CHROMIUM || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
let failures = 0;
async function test(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failures++; console.log('FAIL', name, '\n     ', e.message.replace(/\n/g, ' | ')); }
}
async function open(cfg, opts = {}) {
  config = { brand: { accent: '#e4572e' }, ...cfg };
  body = opts.body ?? '<div data-vs-faq></div>';
  ld = opts.ld ?? '';
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(base + (opts.path || '/'));
  await p.waitForTimeout(500);
  return p;
}
const titles = p => p.$$eval('.vs-faq__title', els => els.map(e => e.textContent));

const faqs = [
  { id: 'b', title: 'Second', description: 'B', rank: 20 },
  { id: 'a', title: 'First', description: '<p>A <strong>bold</strong> <a href="/contact">link</a></p>', rank: 10 },
  { id: 'home', title: 'Home only', description: 'H', pages: ['/'], rank: 30 },
  { id: 'off', title: 'Disabled', description: 'X', enabled: false },
  { id: 'svc', title: 'Services', description: 'S', pages: { include: ['/services/*'], exclude: ['/services/old'] }, rank: 5 },
  { title: 'No rank', description: 'N' },
];

await test('no faqs: plugin not loaded', async () => {
  const p = await open({});
  assert.equal(await p.evaluate(() => !!document.querySelector('script[src*="faq.js"]')), false);
  await p.context().close();
});
await test('home: rank order, disabled hidden, page filter, default rank 0 first', async () => {
  const p = await open({ faqs });
  assert.deepEqual(await titles(p), ['No rank', 'First', 'Second', 'Home only']);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});
await test('other page: home-only item dropped, accordion replaced, heading kept', async () => {
  const p = await open({ faqs }, { path: '/about', body: ACCORDION });
  assert.deepEqual(await titles(p), ['No rank', 'First', 'Second']);
  assert.equal(await p.locator('[data-element-type="ssraccordion"]').count(), 0);
  assert.equal(await p.locator('h2').textContent(), 'Frequently Asked Questions (FAQs)');
  await p.context().close();
});
await test('include/exclude globs', async () => {
  let p = await open({ faqs }, { path: '/services/towing' });
  assert.ok((await titles(p)).includes('Services'), JSON.stringify(await titles(p)));
  await p.context().close();
  p = await open({ faqs }, { path: '/services/old' });
  assert.ok(!(await titles(p)).includes('Services'));
  await p.context().close();
});
await test('no matching items: existing accordion stays', async () => {
  const p = await open({ faqs: [{ title: 'Elsewhere', description: 'E', pages: ['/nowhere'] }] }, { body: ACCORDION });
  assert.equal(await p.locator('[data-element-type="ssraccordion"]').count(), 1);
  assert.equal(await p.locator('.vs-faq').count(), 0);
  await p.context().close();
});
await test('page without a section: nothing inserted', async () => {
  const p = await open({ faqs }, { body: '<p>No faq here</p>' });
  assert.equal(await p.locator('.vs-faq').count(), 0);
  await p.context().close();
});
await test('answers sanitized, plain text wrapped, links kept', async () => {
  const p = await open({ faqs: [
    { title: 'Q1', description: '<p onclick="x()">Hi<script>window.pwned=1</script> <a href="javascript:alert(1)">bad</a> <a href="https://example.com" target="_blank">ok</a></p><img src=x onerror=alert(1)>', rank: 1 },
    { title: 'Q2', description: 'Para one\n\nPara two', rank: 2 },
    { title: 'Q3', description: 'Lead in <ul><li>one</li></ul>', rank: 3 },
  ] });
  const html = await p.$eval('.vs-faq', e => e.innerHTML);
  assert.ok(!/onclick|script|onerror|<img|javascript:/i.test(html), html);
  assert.equal(await p.evaluate(() => window.pwned), undefined);
  assert.equal(await p.locator('.vs-faq a[href="https://example.com"][rel="noopener"]').count(), 1);
  assert.deepEqual(await p.$$eval('.vs-faq__item:nth-child(2) .vs-faq__answer p', els => els.map(e => e.textContent)), ['Para one', 'Para two']);
  assert.equal(await p.$eval('.vs-faq__item:nth-child(3) .vs-faq__answer', e => e.querySelector('p').tagName + ':' + e.querySelector('p').textContent.trim()), 'P:Lead in');
  await p.context().close();
});
await test('details toggle, anchor id, tracking', async () => {
  const p = await open({ faqs });
  const d = p.locator('#faq-a');
  assert.equal(await d.evaluate(e => e.open), false);
  await d.locator('summary').click();
  assert.equal(await d.evaluate(e => e.open), true);
  const ev = await p.evaluate(() => (window.dataLayer || []).filter(x => x.event === 'faq_open'));
  assert.equal(ev.length, 1); assert.equal(ev[0].faq_id, 'a');
  await p.context().close();
});
await test('chevron on every question, turns when open', async () => {
  const p = await open({ faqs }, { body: '<style>summary::after, summary::before, *::after { display: none !important; }</style><div data-vs-faq></div>' });
  assert.equal(await p.locator('.vs-faq__question > .vs-faq__icon svg').count(), 4);
  const icon = p.locator('#faq-a .vs-faq__icon');
  const box = await icon.boundingBox();
  assert.ok(box && box.width >= 20 && box.height >= 20, JSON.stringify(box));
  assert.equal(await icon.getAttribute('aria-hidden'), 'true');
  await p.locator('#faq-a summary').click();
  await p.waitForTimeout(400);
  assert.equal(await icon.evaluate(e => getComputedStyle(e).transform), 'matrix(-1, 0, 0, -1, 0, 0)');
  await p.context().close();
});
await test('answer slides open and closed quickly', async () => {
  const p = await open({ faqs: [{ id: 'long', title: 'Long', description: Array(8).fill('<p>Line of answer text.</p>').join('') }] });
  const d = p.locator('#faq-long');
  const ans = d.locator('.vs-faq__answer');
  await d.locator('summary').click();
  assert.equal(await d.evaluate(e => e.open), true);
  const mid = await ans.evaluate(e => new Promise(r => setTimeout(() => r(e.getBoundingClientRect().height), 60)));
  await p.waitForTimeout(300);
  const full = await ans.evaluate(e => e.getBoundingClientRect().height);
  assert.ok(mid > 0 && mid < full, `mid ${mid} full ${full}`);
  await d.locator('summary').click();
  assert.equal(await d.evaluate(e => e.open), true, 'stays open while sliding up');
  await p.waitForTimeout(300);
  assert.equal(await d.evaluate(e => e.open), false);
  const ev = await p.evaluate(() => (window.dataLayer || []).filter(x => x.event === 'faq_open'));
  assert.equal(ev.length, 1);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});
await test('reduced motion: instant toggle', async () => {
  const ctxOpts = { reducedMotion: 'reduce' };
  config = { faqs };
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  await p.goto(base + '/'); await p.waitForTimeout(500);
  await p.locator('#faq-a summary').click();
  assert.equal(await p.locator('#faq-a').evaluate(e => e.open && e.getAnimations({ subtree: true }).length === 0), true);
  await p.locator('#faq-a summary').click();
  assert.equal(await p.locator('#faq-a').evaluate(e => e.open), false);
  await ctx.close();
});
await test('FAQPage JSON-LD added once, not duplicated', async () => {
  let p = await open({ faqs });
  const blocks = await p.$$eval('script[type="application/ld+json"]', els => els.map(e => JSON.parse(e.textContent)));
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]['@type'], 'FAQPage');
  assert.equal(blocks[0].mainEntity.length, 4);
  assert.equal(blocks[0].mainEntity[1].acceptedAnswer.text, 'A bold link');
  await p.context().close();
  p = await open({ faqs }, { ld: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>' });
  assert.equal(await p.locator('script[type="application/ld+json"]').count(), 1);
  await p.context().close();
});
await test('groups: named placeholder gets its group plus ungrouped items', async () => {
  const p = await open({ faqs: [
    { title: 'G1', description: 'x', group: 'pricing' },
    { title: 'G2', description: 'x', group: 'other' },
    { title: 'All', description: 'x' },
  ] }, { body: '<div data-vs-faq="pricing"></div>' });
  assert.deepEqual((await titles(p)).sort(), ['All', 'G1']);
  await p.context().close();
});

await browser.close(); server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
