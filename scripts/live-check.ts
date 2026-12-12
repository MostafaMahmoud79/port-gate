/* Live sweep: loads every page on the deployed URL in a real browser, signed in,
   and fails on console errors, failed requests, blank screens or error states.
   Usage: node scripts/live-check.ts [baseUrl] */
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const WIDTH = Number(process.argv[3] || 375);
const ROUTES = [
  '/login', '/bookings', '/checkin', '/dashboard', '/reports', '/supervisor',
  '/queue', '/appointments', '/customs', '/import', '/map', '/profile',
  '/audit', '/registry', '/weighbridge', '/users', '/docs'
];

const results: { route: string; ok: boolean; why: string }[] = [];
const fail = (route: string, why: string) => results.push({ route, ok: false, why });
const pass = (route: string) => results.push({ route, ok: true, why: '' });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});

// Sign in once; the cookie carries every authenticated route.
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: 812, isMobile: WIDTH < 700, hasTouch: true });
await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => !!document.querySelector('input[type="email"]'), { timeout: 40000 });
await page.type('input[type="email"]', 'manager@portgate.demo');
await page.type('input[type="password"]', 'gate2026');
await page.click('button[type=submit]');
await page.waitForFunction(() => location.pathname !== '/login', { timeout: 40000 });
await page.close();

for (const route of ROUTES) {
  const p = await browser.newPage();
  const errors: string[] = [];
  const failed: string[] = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  p.on('requestfailed', (r) => failed.push(r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')));
  p.on('response', (r) => { if (r.status() >= 500) failed.push(r.url().slice(0, 120) + ' HTTP ' + r.status()); });
  await p.setViewport({ width: WIDTH, height: 812, isMobile: WIDTH < 700, hasTouch: true });
  try {
    await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 1200));
    const state = await p.evaluate(() => {
      const sc = [...document.querySelectorAll<HTMLElement>('.pg-screen')].find((e) => !e.hidden);
      const root = sc || document.querySelector<HTMLElement>('#root') || document.body;
      const text = (root.innerText || '').trim();
      return {
        chars: text.length,
        errorState: /اتقطع|حصل خطأ|Something went wrong|connection lost/i.test(text),
        notFound: /(this page doesn't exist|الصفحة مش موجودة|404 not found|not_found_page)/i.test(text),
        title: (sc?.querySelector('.pg-page-title')?.textContent || document.title || '').trim(),
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    if (errors.length) fail(route, 'console/page errors: ' + errors[0]);
    else if (failed.length) fail(route, 'failed request: ' + failed[0]);
    else if (state.notFound) fail(route, 'rendered a not-found page');
    else if (state.errorState) fail(route, 'rendered an error state');
    else if (state.chars < 40) fail(route, 'rendered blank (' + state.chars + ' chars)');
    else if (state.overflow > 2) fail(route, 'horizontal overflow by ' + state.overflow + 'px');
    else if (route === '/users') {
      // A bidi flip passes every console and network check, so compare the
      // rendered phone against the stored value character by character.
      const phone = await p.evaluate(() => {
        const cell = [...document.querySelectorAll('.pg-table td')].find((td) => /\+?\d{10,15}/.test(td.textContent || ''));
        return cell ? (cell.textContent || '').trim() : '';
      });
      if (phone !== '01000000000') fail(route, 'the expected demo placeholder was not rendered');
      else pass(route);
    }
    else pass(route);
  } catch (e) {
    fail(route, 'load failed: ' + (e instanceof Error ? e.message : String(e)).slice(0, 120));
  }
  await p.close();
}

await browser.close();

const ok = results.filter((r) => r.ok).length;
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.route + (r.ok ? '' : ' — ' + r.why));
console.log(`\n${ok} passed, ${results.length - ok} failed, ${results.length} routes at ${WIDTH}px`);
process.exit(ok === results.length ? 0 : 1);
