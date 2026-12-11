/* Live sweep: loads every page on the deployed URL in a real browser, signed in,
   and fails on console errors, failed requests, blank screens or error states.
   Usage: node scripts/live-check.mjs [baseUrl] */
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const ROUTES = [
  '/login', '/bookings', '/checkin', '/dashboard', '/reports', '/supervisor',
  '/queue', '/appointments', '/customs', '/import', '/map', '/profile',
  '/audit', '/registry', '/weighbridge', '/users', '/docs'
];

const results = [];
const fail = (route, why) => results.push({ route, ok: false, why });
const pass = (route) => results.push({ route, ok: true, why: '' });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});

// Sign in once; the cookie carries every authenticated route.
const page = await browser.newPage();
await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => !!document.querySelector('input[type="email"]'), { timeout: 40000 });
await page.type('input[type="email"]', 'manager@portgate.demo');
await page.type('input[type="password"]', 'gate2026');
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.type === 'submit').click());
await page.waitForFunction(() => location.pathname !== '/login', { timeout: 40000 });
await page.close();

for (const route of ROUTES) {
  const p = await browser.newPage();
  const errors = [];
  const failed = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  p.on('requestfailed', (r) => failed.push(r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')));
  p.on('response', (r) => { if (r.status() >= 500) failed.push(r.url().slice(0, 120) + ' HTTP ' + r.status()); });
  await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  try {
    await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 1200));
    const state = await p.evaluate(() => {
      const sc = [...document.querySelectorAll('.pg-screen')].find((e) => !e.hidden);
      const root = sc || document.querySelector('#root') || document.body;
      const text = (root.innerText || '').trim();
      return {
        chars: text.length,
        errorState: /اتقطع|حصل خطأ|Something went wrong|connection lost/i.test(text),
        notFound: /مش موجودة|doesn't exist|404/i.test(text),
        title: (sc?.querySelector('.pg-page-title')?.textContent || document.title || '').trim()
      };
    });
    if (errors.length) fail(route, 'console/page errors: ' + errors[0]);
    else if (failed.length) fail(route, 'failed request: ' + failed[0]);
    else if (state.notFound) fail(route, 'rendered a not-found page');
    else if (state.errorState) fail(route, 'rendered an error state');
    else if (state.chars < 40) fail(route, 'rendered blank (' + state.chars + ' chars)');
    else pass(route);
  } catch (e) {
    fail(route, 'load failed: ' + e.message.slice(0, 120));
  }
  await p.close();
}

await browser.close();

const ok = results.filter((r) => r.ok).length;
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.route + (r.ok ? '' : ' — ' + r.why));
console.log(`\n${ok} passed, ${results.length - ok} failed, ${results.length} routes`);
process.exit(ok === results.length ? 0 : 1);
